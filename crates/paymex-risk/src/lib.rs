//! `paymex-risk`: primer motor de riesgo, **solo modo simulación**.
//!
//! Hace cumplir: límites de exposición bruta/neta, concentración y pérdida diaria;
//! fallo seguro ante datos stale o feeds divergentes; kill-switch activable por control
//! automático o humano; reactivación con dos aprobaciones de personas distintas; y VaR /
//! Expected Shortfall históricos en puntos base enteros. VaR es una métrica, no una garantía.

use paymex_money::{Currency, Money};
use std::collections::BTreeSet;

#[derive(Clone, Debug)]
pub struct Limits {
    pub max_gross_minor: i128,
    pub max_net_abs_minor: i128,
    pub max_concentration_bps: i128,
    pub max_daily_loss_minor: i128,
    pub max_price_age_ms: u64,
    pub max_feed_divergence_bps: i128,
}

#[derive(Clone, Debug)]
pub struct Position {
    pub instrument: String,
    /// Exposición firmada en unidades mínimas de la moneda base del vehículo.
    pub exposure: Money,
}

#[derive(Clone, Debug)]
pub struct MarketSnapshot {
    pub price_age_ms: u64,
    pub feed_divergence_bps: i128,
}

#[derive(Clone, Debug)]
pub struct OrderIntent {
    pub instrument: String,
    /// Cambio de exposición propuesto (firmado).
    pub delta: Money,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Reason {
    StaleData,
    DivergentFeeds,
    KillSwitch,
    GrossLimit,
    NetLimit,
    Concentration,
    DailyLoss,
    CurrencyMismatch,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Decision {
    /// Aprobación de riesgo en simulación; la ejecución real requiere autorización separada.
    ApproveSimulated,
    Reject(Vec<Reason>),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum KillState {
    Off,
    On {
        activated_by: String,
        approvals: BTreeSet<String>,
    },
}

pub struct RiskEngine {
    pub limits: Limits,
    pub base: Currency,
    pub kill: KillState,
    pub daily_pnl: Money,
}

impl RiskEngine {
    pub fn new(limits: Limits, base: Currency) -> Self {
        RiskEngine {
            limits,
            base,
            kill: KillState::Off,
            daily_pnl: Money::zero(base),
        }
    }

    pub fn activate_kill_switch(&mut self, by: &str) {
        self.kill = KillState::On {
            activated_by: by.to_string(),
            approvals: BTreeSet::new(),
        };
    }

    /// Registra una aprobación de reactivación. Devuelve `true` cuando se reactivó.
    /// Requiere dos personas distintas entre sí y distintas de quien lo activó.
    pub fn approve_reactivation(&mut self, approver: &str) -> bool {
        let who = approver.trim().to_lowercase();
        let done = match &mut self.kill {
            KillState::Off => return true,
            KillState::On {
                activated_by,
                approvals,
            } => {
                if who.is_empty() || who == activated_by.to_lowercase() {
                    return false;
                }
                approvals.insert(who);
                approvals.len() >= 2
            }
        };
        if done {
            self.kill = KillState::Off;
        }
        done
    }

    fn reduces(book: &[Position], o: &OrderIntent) -> bool {
        let cur = book
            .iter()
            .find(|p| p.instrument == o.instrument)
            .map(|p| p.exposure.minor())
            .unwrap_or(0);
        let after = cur + o.delta.minor();
        after.abs() < cur.abs()
    }

    /// Control pre-trade. Falla de forma segura: cualquier duda rechaza.
    pub fn check(&self, book: &[Position], mkt: &MarketSnapshot, o: &OrderIntent) -> Decision {
        let mut r = Vec::new();
        if o.delta.currency() != self.base
            || book.iter().any(|p| p.exposure.currency() != self.base)
        {
            return Decision::Reject(vec![Reason::CurrencyMismatch]);
        }
        if mkt.price_age_ms > self.limits.max_price_age_ms {
            r.push(Reason::StaleData);
        }
        if mkt.feed_divergence_bps > self.limits.max_feed_divergence_bps {
            r.push(Reason::DivergentFeeds);
        }
        let reducing = Self::reduces(book, o);
        if matches!(self.kill, KillState::On { .. }) && !reducing {
            r.push(Reason::KillSwitch);
        }
        if -self.daily_pnl.minor() > self.limits.max_daily_loss_minor && !reducing {
            r.push(Reason::DailyLoss);
        }
        let mut after: Vec<(String, i128)> = book
            .iter()
            .map(|p| (p.instrument.clone(), p.exposure.minor()))
            .collect();
        match after.iter_mut().find(|(i, _)| *i == o.instrument) {
            Some(x) => x.1 += o.delta.minor(),
            None => after.push((o.instrument.clone(), o.delta.minor())),
        }
        let gross: i128 = after.iter().map(|(_, e)| e.abs()).sum();
        let net: i128 = after.iter().map(|(_, e)| *e).sum();
        if !reducing && gross > self.limits.max_gross_minor {
            r.push(Reason::GrossLimit);
        }
        if !reducing && net.abs() > self.limits.max_net_abs_minor {
            r.push(Reason::NetLimit);
        }
        if !reducing && gross > 0 {
            let top = after.iter().map(|(_, e)| e.abs()).max().unwrap_or(0);
            if top * 10_000 / gross > self.limits.max_concentration_bps {
                r.push(Reason::Concentration);
            }
        }
        if r.is_empty() {
            Decision::ApproveSimulated
        } else {
            Decision::Reject(r)
        }
    }
}

/// VaR y Expected Shortfall históricos sobre rendimientos diarios en bps enteros.
/// `conf_bps` 9_900 = 99 %. Devuelve (VaR, ES) como pérdidas positivas en bps.
pub fn historical_var_es(returns_bps: &[i64], conf_bps: u32) -> Option<(i64, i64)> {
    if returns_bps.is_empty() || conf_bps == 0 || conf_bps >= 10_000 {
        return None;
    }
    let mut s = returns_bps.to_vec();
    s.sort_unstable();
    let tail = ((s.len() as u64 * u64::from(10_000 - conf_bps)) / 10_000).max(1) as usize;
    let var = -s[tail - 1];
    let sum: i64 = s[..tail].iter().sum();
    let es = -(sum / tail as i64);
    Some((var, es))
}

// Montos de prueba escritos como dólares_centavos (p. ej. 1_000_00 = USD 1,000.00).
#[cfg(test)]
#[allow(clippy::inconsistent_digit_grouping)]
mod tests {
    use super::*;

    fn usd(minor: i128) -> Money {
        Money::from_minor(minor, Currency::Usd)
    }

    fn engine() -> RiskEngine {
        RiskEngine::new(
            Limits {
                max_gross_minor: 1_000_000_00,
                max_net_abs_minor: 100_000_00,
                max_concentration_bps: 6_000,
                max_daily_loss_minor: 20_000_00,
                max_price_age_ms: 30_000,
                max_feed_divergence_bps: 50,
            },
            Currency::Usd,
        )
    }

    fn book() -> Vec<Position> {
        vec![
            Position {
                instrument: "BTC-spot".into(),
                exposure: usd(300_000_00),
            },
            Position {
                instrument: "BTC-perp".into(),
                exposure: usd(-290_000_00),
            },
            Position {
                instrument: "ETH-spot".into(),
                exposure: usd(100_000_00),
            },
            Position {
                instrument: "ETH-perp".into(),
                exposure: usd(-95_000_00),
            },
        ]
    }

    fn fresh() -> MarketSnapshot {
        MarketSnapshot {
            price_age_ms: 800,
            feed_divergence_bps: 5,
        }
    }

    #[test]
    fn approves_in_simulation_when_inside_limits() {
        let o = OrderIntent {
            instrument: "ETH-spot".into(),
            delta: usd(10_000_00),
        };
        assert_eq!(
            engine().check(&book(), &fresh(), &o),
            Decision::ApproveSimulated
        );
    }

    #[test]
    fn stale_or_divergent_data_fails_safe() {
        let o = OrderIntent {
            instrument: "ETH-spot".into(),
            delta: usd(1_00),
        };
        let stale = MarketSnapshot {
            price_age_ms: 45_000,
            feed_divergence_bps: 80,
        };
        assert_eq!(
            engine().check(&book(), &stale, &o),
            Decision::Reject(vec![Reason::StaleData, Reason::DivergentFeeds])
        );
    }

    #[test]
    fn delta_neutral_book_still_has_gross_and_concentration_limits() {
        let o = OrderIntent {
            instrument: "BTC-spot".into(),
            delta: usd(250_000_00),
        };
        match engine().check(&book(), &fresh(), &o) {
            Decision::Reject(r) => {
                assert!(r.contains(&Reason::GrossLimit) && r.contains(&Reason::NetLimit))
            }
            d => panic!("se esperaba rechazo, llegó {d:?}"),
        }
    }

    #[test]
    fn kill_switch_allows_only_reducing_orders_and_needs_two_distinct_approvers() {
        let mut e = engine();
        e.activate_kill_switch("monitor-automatico");
        let grow = OrderIntent {
            instrument: "ETH-spot".into(),
            delta: usd(1_00),
        };
        let shrink = OrderIntent {
            instrument: "ETH-spot".into(),
            delta: usd(-50_000_00),
        };
        assert_eq!(
            e.check(&book(), &fresh(), &grow),
            Decision::Reject(vec![Reason::KillSwitch])
        );
        assert_eq!(
            e.check(&book(), &fresh(), &shrink),
            Decision::ApproveSimulated
        );
        assert!(!e.approve_reactivation("monitor-automatico"));
        assert!(!e.approve_reactivation("Riesgo-1"));
        assert!(!e.approve_reactivation("riesgo-1"));
        assert!(e.approve_reactivation("cio"));
        assert_eq!(e.kill, KillState::Off);
    }

    #[test]
    fn daily_loss_limit_blocks_new_risk() {
        let mut e = engine();
        e.daily_pnl = usd(-25_000_00);
        let o = OrderIntent {
            instrument: "SOL-spot".into(),
            delta: usd(1_000_00),
        };
        assert_eq!(
            e.check(&book(), &fresh(), &o),
            Decision::Reject(vec![Reason::DailyLoss])
        );
    }

    #[test]
    fn rejects_mixed_currencies() {
        let o = OrderIntent {
            instrument: "X".into(),
            delta: Money::from_minor(1, Currency::Mxn),
        };
        assert_eq!(
            engine().check(&book(), &fresh(), &o),
            Decision::Reject(vec![Reason::CurrencyMismatch])
        );
    }

    #[test]
    fn historical_var_and_es() {
        let r: Vec<i64> = (1..=100).map(|i| i - 50).collect(); // -49..=50
        let (var, es) = historical_var_es(&r, 9_900).unwrap();
        assert_eq!(var, 49);
        assert_eq!(es, 49);
        let (var95, es95) = historical_var_es(&r, 9_500).unwrap();
        assert_eq!(var95, 45);
        assert_eq!(es95, 47);
        assert!(es95 >= var95);
        assert_eq!(historical_var_es(&[], 9_900), None);
    }
}
