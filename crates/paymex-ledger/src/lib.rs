//! `paymex-ledger`: libro de doble entrada segregado por entidad.
//!
//! Invariantes que el tipo hace cumplir (y que las pruebas verifican):
//! 1. Cada transacción cuadra por moneda: suma de débitos == suma de créditos.
//! 2. Una transacción afecta cuentas de una sola entidad: los activos de clientes, del
//!    fondo, de la administradora, del colateral y de las reservas nunca se mezclan.
//!    Una transferencia entre entidades son dos transacciones con cuentas puente.
//! 3. Idempotencia: la misma llave con el mismo contenido no se aplica dos veces; la misma
//!    llave con contenido distinto es un error.
//! 4. Ningún agente escribe directamente: solo actores humanos o el sistema autorizado.
//! 5. El diario es append-only y cada asiento encadena el hash SHA-256 del anterior.

use paymex_money::{Currency, Money, MoneyError};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap};
use std::fmt;

/// Clases de entidad del prompt maestro (A–F). Cada una lleva ledger y llaves propios.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum EntityClass {
    /// A) activos y pasivos operativos de PAYMEX.
    PaymexOperating,
    /// B) activos de clientes.
    ClientAssets,
    /// C) activos del fondo (por vehículo).
    Fund,
    /// D) activos propios de la administradora.
    Manager,
    /// E) colateral comprometido.
    PledgedCollateral,
    /// F) reservas que respaldan obligaciones.
    Reserves,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct EntityId(pub String);

#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct AccountId(pub String);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AccountKind {
    Asset,
    Liability,
    Equity,
    Income,
    Expense,
}

#[derive(Clone, Debug)]
pub struct Account {
    pub id: AccountId,
    pub entity: EntityId,
    pub currency: Currency,
    pub kind: AccountKind,
}

/// Quién pide el asiento. Los agentes proponen; nunca escriben.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Actor {
    Human(String),
    System(String),
    Agent(String),
}

/// Línea del asiento: monto positivo = débito, negativo = crédito.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Posting {
    pub account: AccountId,
    pub amount: Money,
}

#[derive(Clone, Debug)]
pub struct Transaction {
    pub idempotency_key: String,
    pub entity: EntityId,
    pub memo: String,
    pub actor: Actor,
    pub postings: Vec<Posting>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum LedgerError {
    AgentWriteForbidden(String),
    UnknownEntity(EntityId),
    UnknownAccount(AccountId),
    DuplicateAccount(AccountId),
    CrossEntityPosting {
        account: AccountId,
        expected: EntityId,
    },
    CurrencyMismatch {
        account: AccountId,
    },
    Unbalanced {
        currency: Currency,
    },
    TooFewPostings,
    ZeroPosting(AccountId),
    IdempotencyConflict(String),
    Money(MoneyError),
}

impl fmt::Display for LedgerError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{self:?}")
    }
}

impl std::error::Error for LedgerError {}

impl From<MoneyError> for LedgerError {
    fn from(e: MoneyError) -> Self {
        LedgerError::Money(e)
    }
}

#[derive(Clone, Debug)]
pub struct JournalEntry {
    pub seq: u64,
    pub tx: Transaction,
    pub prev_hash: [u8; 32],
    pub hash: [u8; 32],
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Receipt {
    pub seq: u64,
    pub duplicate: bool,
    pub hash_hex: String,
}

#[derive(Default)]
pub struct Ledger {
    entities: HashMap<EntityId, EntityClass>,
    accounts: HashMap<AccountId, Account>,
    balances: HashMap<AccountId, Money>,
    journal: Vec<JournalEntry>,
    keys: HashMap<String, ([u8; 32], u64)>,
}

fn hex(h: &[u8; 32]) -> String {
    h.iter().map(|b| format!("{b:02x}")).collect()
}

fn canonical(tx: &Transaction) -> String {
    let actor = match &tx.actor {
        Actor::Human(n) => format!("human:{n}"),
        Actor::System(n) => format!("system:{n}"),
        Actor::Agent(n) => format!("agent:{n}"),
    };
    let lines: Vec<String> = tx
        .postings
        .iter()
        .map(|p| {
            format!(
                "{}={}:{}",
                p.account.0,
                p.amount.minor(),
                p.amount.currency().code()
            )
        })
        .collect();
    format!(
        "{}|{}|{}|{}|{}",
        tx.idempotency_key,
        tx.entity.0,
        tx.memo,
        actor,
        lines.join(",")
    )
}

fn digest(parts: &[&[u8]]) -> [u8; 32] {
    let mut h = Sha256::new();
    for p in parts {
        h.update(p);
    }
    h.finalize().into()
}

impl Ledger {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add_entity(&mut self, id: &str, class: EntityClass) -> EntityId {
        let e = EntityId(id.to_string());
        self.entities.insert(e.clone(), class);
        e
    }

    pub fn entity_class(&self, id: &EntityId) -> Option<EntityClass> {
        self.entities.get(id).copied()
    }

    pub fn open_account(
        &mut self,
        id: &str,
        entity: &EntityId,
        currency: Currency,
        kind: AccountKind,
    ) -> Result<AccountId, LedgerError> {
        if !self.entities.contains_key(entity) {
            return Err(LedgerError::UnknownEntity(entity.clone()));
        }
        let aid = AccountId(id.to_string());
        if self.accounts.contains_key(&aid) {
            return Err(LedgerError::DuplicateAccount(aid));
        }
        self.accounts.insert(
            aid.clone(),
            Account {
                id: aid.clone(),
                entity: entity.clone(),
                currency,
                kind,
            },
        );
        self.balances.insert(aid.clone(), Money::zero(currency));
        Ok(aid)
    }

    pub fn balance(&self, id: &AccountId) -> Option<Money> {
        self.balances.get(id).copied()
    }

    pub fn journal(&self) -> &[JournalEntry] {
        &self.journal
    }

    fn validate(&self, tx: &Transaction) -> Result<(), LedgerError> {
        if let Actor::Agent(name) = &tx.actor {
            return Err(LedgerError::AgentWriteForbidden(name.clone()));
        }
        if !self.entities.contains_key(&tx.entity) {
            return Err(LedgerError::UnknownEntity(tx.entity.clone()));
        }
        if tx.postings.len() < 2 {
            return Err(LedgerError::TooFewPostings);
        }
        let mut sums: BTreeMap<Currency, Money> = BTreeMap::new();
        for p in &tx.postings {
            let acc = self
                .accounts
                .get(&p.account)
                .ok_or_else(|| LedgerError::UnknownAccount(p.account.clone()))?;
            if acc.entity != tx.entity {
                return Err(LedgerError::CrossEntityPosting {
                    account: p.account.clone(),
                    expected: tx.entity.clone(),
                });
            }
            if acc.currency != p.amount.currency() {
                return Err(LedgerError::CurrencyMismatch {
                    account: p.account.clone(),
                });
            }
            if p.amount.is_zero() {
                return Err(LedgerError::ZeroPosting(p.account.clone()));
            }
            let cur = p.amount.currency();
            let s = sums.get(&cur).copied().unwrap_or(Money::zero(cur));
            sums.insert(cur, s.checked_add(p.amount)?);
        }
        if let Some((cur, _)) = sums.iter().find(|(_, m)| !m.is_zero()) {
            return Err(LedgerError::Unbalanced { currency: *cur });
        }
        Ok(())
    }

    /// Valida y aplica un asiento de forma atómica: o se aplica completo o no cambia nada.
    pub fn post(&mut self, tx: Transaction) -> Result<Receipt, LedgerError> {
        let content = canonical(&tx);
        let content_hash = digest(&[content.as_bytes()]);
        if let Some((h, seq)) = self.keys.get(&tx.idempotency_key) {
            return if *h == content_hash {
                Ok(Receipt {
                    seq: *seq,
                    duplicate: true,
                    hash_hex: hex(&self.journal[*seq as usize].hash),
                })
            } else {
                Err(LedgerError::IdempotencyConflict(tx.idempotency_key.clone()))
            };
        }
        self.validate(&tx)?;
        let mut next: Vec<(AccountId, Money)> = Vec::with_capacity(tx.postings.len());
        for p in &tx.postings {
            let base = next
                .iter()
                .rev()
                .find(|(a, _)| *a == p.account)
                .map(|(_, m)| *m)
                .or_else(|| self.balance(&p.account))
                .ok_or_else(|| LedgerError::UnknownAccount(p.account.clone()))?;
            next.push((p.account.clone(), base.checked_add(p.amount)?));
        }
        for (a, m) in next {
            self.balances.insert(a, m);
        }
        let seq = self.journal.len() as u64;
        let prev = self.journal.last().map(|e| e.hash).unwrap_or([0u8; 32]);
        let hash = digest(&[&prev, &seq.to_be_bytes(), content.as_bytes()]);
        self.keys
            .insert(tx.idempotency_key.clone(), (content_hash, seq));
        self.journal.push(JournalEntry {
            seq,
            tx,
            prev_hash: prev,
            hash,
        });
        Ok(Receipt {
            seq,
            duplicate: false,
            hash_hex: hex(&hash),
        })
    }

    /// Recalcula la cadena completa: detecta cualquier alteración del diario.
    pub fn verify_chain(&self) -> bool {
        let mut prev = [0u8; 32];
        for e in &self.journal {
            let h = digest(&[&prev, &e.seq.to_be_bytes(), canonical(&e.tx).as_bytes()]);
            if e.prev_hash != prev || e.hash != h {
                return false;
            }
            prev = h;
        }
        true
    }

    /// Balanza de comprobación por entidad: debe sumar cero en cada moneda.
    pub fn trial_balance(&self, entity: &EntityId) -> BTreeMap<Currency, i128> {
        let mut out = BTreeMap::new();
        for (id, acc) in &self.accounts {
            if &acc.entity == entity {
                let m = self
                    .balances
                    .get(id)
                    .copied()
                    .unwrap_or(Money::zero(acc.currency));
                *out.entry(acc.currency).or_insert(0) += m.minor();
            }
        }
        out
    }

    /// Solo para pruebas de manipulación: permite alterar un asiento ya escrito.
    #[cfg(test)]
    fn tamper(&mut self, seq: usize, memo: &str) {
        self.journal[seq].tx.memo = memo.to_string();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mxn(s: &str) -> Money {
        Money::parse(s, Currency::Mxn).unwrap()
    }

    fn setup() -> (Ledger, EntityId, EntityId) {
        let mut l = Ledger::new();
        let fund = l.add_entity("fondo-gerry-v1", EntityClass::Fund);
        let clients = l.add_entity("clientes-mx", EntityClass::ClientAssets);
        l.open_account("fondo:banco:mxn", &fund, Currency::Mxn, AccountKind::Asset)
            .unwrap();
        l.open_account(
            "fondo:capital:mxn",
            &fund,
            Currency::Mxn,
            AccountKind::Equity,
        )
        .unwrap();
        l.open_account(
            "clientes:banco:mxn",
            &clients,
            Currency::Mxn,
            AccountKind::Asset,
        )
        .unwrap();
        l.open_account(
            "clientes:obligacion:mxn",
            &clients,
            Currency::Mxn,
            AccountKind::Liability,
        )
        .unwrap();
        (l, fund, clients)
    }

    fn tx(key: &str, entity: &EntityId, lines: &[(&str, Money)]) -> Transaction {
        Transaction {
            idempotency_key: key.into(),
            entity: entity.clone(),
            memo: "aportación".into(),
            actor: Actor::Human("tesorera".into()),
            postings: lines
                .iter()
                .map(|(a, m)| Posting {
                    account: AccountId(a.to_string()),
                    amount: *m,
                })
                .collect(),
        }
    }

    #[test]
    fn balanced_transaction_posts_and_trial_balance_is_zero() {
        let (mut l, fund, _) = setup();
        let r = l
            .post(tx(
                "k1",
                &fund,
                &[
                    ("fondo:banco:mxn", mxn("1000")),
                    ("fondo:capital:mxn", mxn("-1000")),
                ],
            ))
            .unwrap();
        assert_eq!(r.seq, 0);
        assert_eq!(
            l.balance(&AccountId("fondo:banco:mxn".into())).unwrap(),
            mxn("1000")
        );
        assert!(l.trial_balance(&fund).values().all(|v| *v == 0));
    }

    #[test]
    fn unbalanced_transaction_is_rejected_and_changes_nothing() {
        let (mut l, fund, _) = setup();
        let e = l.post(tx(
            "k1",
            &fund,
            &[
                ("fondo:banco:mxn", mxn("1000")),
                ("fondo:capital:mxn", mxn("-999.99")),
            ],
        ));
        assert_eq!(
            e,
            Err(LedgerError::Unbalanced {
                currency: Currency::Mxn
            })
        );
        assert!(l.journal().is_empty());
        assert!(l
            .balance(&AccountId("fondo:banco:mxn".into()))
            .unwrap()
            .is_zero());
    }

    #[test]
    fn fund_and_client_assets_never_mix() {
        let (mut l, fund, _) = setup();
        let e = l.post(tx(
            "k1",
            &fund,
            &[
                ("fondo:banco:mxn", mxn("50")),
                ("clientes:obligacion:mxn", mxn("-50")),
            ],
        ));
        assert!(matches!(e, Err(LedgerError::CrossEntityPosting { .. })));
    }

    #[test]
    fn agents_cannot_write_to_the_ledger() {
        let (mut l, fund, _) = setup();
        let mut t = tx(
            "k1",
            &fund,
            &[
                ("fondo:banco:mxn", mxn("1")),
                ("fondo:capital:mxn", mxn("-1")),
            ],
        );
        t.actor = Actor::Agent("AG-21 NAV".into());
        assert_eq!(
            l.post(t),
            Err(LedgerError::AgentWriteForbidden("AG-21 NAV".into()))
        );
    }

    #[test]
    fn idempotency_key_replay_is_safe_and_conflicts_are_errors() {
        let (mut l, fund, _) = setup();
        let t = tx(
            "pago-001",
            &fund,
            &[
                ("fondo:banco:mxn", mxn("10")),
                ("fondo:capital:mxn", mxn("-10")),
            ],
        );
        let a = l.post(t.clone()).unwrap();
        let b = l.post(t).unwrap();
        assert!(!a.duplicate && b.duplicate && a.hash_hex == b.hash_hex);
        assert_eq!(l.journal().len(), 1);
        let other = tx(
            "pago-001",
            &fund,
            &[
                ("fondo:banco:mxn", mxn("11")),
                ("fondo:capital:mxn", mxn("-11")),
            ],
        );
        assert_eq!(
            l.post(other),
            Err(LedgerError::IdempotencyConflict("pago-001".into()))
        );
    }

    #[test]
    fn currency_and_shape_are_validated() {
        let (mut l, fund, _) = setup();
        let usd = Money::parse("1", Currency::Usd).unwrap();
        assert!(matches!(
            l.post(tx(
                "a",
                &fund,
                &[
                    ("fondo:banco:mxn", usd),
                    ("fondo:capital:mxn", usd.checked_neg().unwrap())
                ]
            )),
            Err(LedgerError::CurrencyMismatch { .. })
        ));
        assert_eq!(
            l.post(tx("b", &fund, &[("fondo:banco:mxn", mxn("1"))])),
            Err(LedgerError::TooFewPostings)
        );
        assert!(matches!(
            l.post(tx(
                "c",
                &fund,
                &[
                    ("fondo:banco:mxn", mxn("0")),
                    ("fondo:capital:mxn", mxn("0"))
                ]
            )),
            Err(LedgerError::ZeroPosting(_))
        ));
        assert!(matches!(
            l.post(tx(
                "d",
                &fund,
                &[("no:existe", mxn("1")), ("fondo:capital:mxn", mxn("-1"))]
            )),
            Err(LedgerError::UnknownAccount(_))
        ));
    }

    #[test]
    fn hash_chain_detects_tampering() {
        let (mut l, fund, clients) = setup();
        l.post(tx(
            "k1",
            &fund,
            &[
                ("fondo:banco:mxn", mxn("100")),
                ("fondo:capital:mxn", mxn("-100")),
            ],
        ))
        .unwrap();
        l.post(tx(
            "k2",
            &clients,
            &[
                ("clientes:banco:mxn", mxn("250")),
                ("clientes:obligacion:mxn", mxn("-250")),
            ],
        ))
        .unwrap();
        assert!(l.verify_chain());
        l.tamper(0, "memo alterado");
        assert!(!l.verify_chain());
    }

    #[test]
    fn many_random_balanced_postings_keep_every_entity_at_zero() {
        let (mut l, fund, clients) = setup();
        let mut s: u64 = 7;
        for i in 0..2_000 {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            let amt = Money::from_minor((s % 1_000_000) as i128 + 1, Currency::Mxn);
            let (e, a, b) = if s.is_multiple_of(2) {
                (&fund, "fondo:banco:mxn", "fondo:capital:mxn")
            } else {
                (&clients, "clientes:banco:mxn", "clientes:obligacion:mxn")
            };
            l.post(tx(
                &format!("k{i}"),
                e,
                &[(a, amt), (b, amt.checked_neg().unwrap())],
            ))
            .unwrap();
        }
        assert!(l.trial_balance(&fund).values().all(|v| *v == 0));
        assert!(l.trial_balance(&clients).values().all(|v| *v == 0));
        assert!(l.verify_chain());
        assert_eq!(l.entity_class(&clients), Some(EntityClass::ClientAssets));
    }
}
