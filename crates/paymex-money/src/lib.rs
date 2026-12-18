//! `paymex-money`: cantidades monetarias exactas.
//!
//! Regla no negociable: nunca `f64` para dinero, saldos contables o NAV. Cada monto es un
//! entero en la unidad mínima de su moneda (centavos, satoshis, micro-USDC, wei) y cada
//! conversión declara su modo de redondeo.

use std::fmt;
use std::str::FromStr;

/// Monedas y activos soportados por el prototipo. La escala es el número de decimales
/// de la unidad mínima contable.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Currency {
    Mxn,
    Usd,
    Cny,
    Btc,
    Usdc,
    Usdt,
    Eth,
}

impl Currency {
    /// Decimales de la unidad mínima.
    pub const fn scale(self) -> u32 {
        match self {
            Currency::Mxn | Currency::Usd | Currency::Cny => 2,
            Currency::Btc => 8,
            Currency::Usdc | Currency::Usdt => 6,
            Currency::Eth => 18,
        }
    }

    /// Código en mayúsculas (ISO 4217 cuando existe).
    pub const fn code(self) -> &'static str {
        match self {
            Currency::Mxn => "MXN",
            Currency::Usd => "USD",
            Currency::Cny => "CNY",
            Currency::Btc => "BTC",
            Currency::Usdc => "USDC",
            Currency::Usdt => "USDT",
            Currency::Eth => "ETH",
        }
    }
}

impl FromStr for Currency {
    type Err = MoneyError;
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.to_ascii_uppercase().as_str() {
            "MXN" => Ok(Currency::Mxn),
            "USD" => Ok(Currency::Usd),
            "CNY" => Ok(Currency::Cny),
            "BTC" => Ok(Currency::Btc),
            "USDC" => Ok(Currency::Usdc),
            "USDT" => Ok(Currency::Usdt),
            "ETH" => Ok(Currency::Eth),
            other => Err(MoneyError::UnknownCurrency(other.to_string())),
        }
    }
}

/// Errores explícitos: nunca se devuelve un monto silenciosamente incorrecto.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum MoneyError {
    CurrencyMismatch { left: Currency, right: Currency },
    Overflow,
    InvalidAmount(String),
    TooManyDecimals { currency: Currency, max: u32 },
    UnknownCurrency(String),
    ZeroDenominator,
}

impl fmt::Display for MoneyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            MoneyError::CurrencyMismatch { left, right } => {
                write!(f, "monedas distintas: {} vs {}", left.code(), right.code())
            }
            MoneyError::Overflow => write!(f, "desbordamiento aritmético"),
            MoneyError::InvalidAmount(s) => write!(f, "monto inválido: {s}"),
            MoneyError::TooManyDecimals { currency, max } => {
                write!(f, "{} admite máximo {max} decimales", currency.code())
            }
            MoneyError::UnknownCurrency(s) => write!(f, "moneda desconocida: {s}"),
            MoneyError::ZeroDenominator => write!(f, "denominador cero"),
        }
    }
}

impl std::error::Error for MoneyError {}

/// Modo de redondeo declarado en cada operación que puede perder precisión.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rounding {
    /// Banquero: mitad al par. Default contable para comisiones y conversiones.
    HalfEven,
    /// Hacia cero.
    Down,
    /// Alejándose de cero.
    Up,
}

/// Monto exacto en unidades mínimas.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Money {
    minor: i128,
    currency: Currency,
}

impl Money {
    pub const fn from_minor(minor: i128, currency: Currency) -> Self {
        Money { minor, currency }
    }

    pub const fn zero(currency: Currency) -> Self {
        Money { minor: 0, currency }
    }

    pub const fn minor(self) -> i128 {
        self.minor
    }

    pub const fn currency(self) -> Currency {
        self.currency
    }

    pub const fn is_zero(self) -> bool {
        self.minor == 0
    }

    pub const fn is_negative(self) -> bool {
        self.minor < 0
    }

    /// Parseo exacto de un decimal ("-1234.56"). Rechaza más decimales que la escala.
    pub fn parse(text: &str, currency: Currency) -> Result<Self, MoneyError> {
        let t = text.trim().replace('_', "");
        let (neg, body) = match t.strip_prefix('-') {
            Some(rest) => (true, rest.to_string()),
            None => (false, t.clone()),
        };
        let mut parts = body.splitn(2, '.');
        let int_part = parts.next().unwrap_or("");
        let frac_part = parts.next().unwrap_or("");
        let valid = |s: &str| s.chars().all(|c| c.is_ascii_digit());
        if int_part.is_empty() || !valid(int_part) || !valid(frac_part) {
            return Err(MoneyError::InvalidAmount(text.to_string()));
        }
        let scale = currency.scale();
        if frac_part.len() as u32 > scale {
            return Err(MoneyError::TooManyDecimals {
                currency,
                max: scale,
            });
        }
        let padded = format!("{frac_part:0<width$}", width = scale as usize);
        let digits = format!("{int_part}{padded}");
        let minor: i128 = digits.parse().map_err(|_| MoneyError::Overflow)?;
        Ok(Money {
            minor: if neg { -minor } else { minor },
            currency,
        })
    }

    fn same(self, other: Money) -> Result<(), MoneyError> {
        if self.currency == other.currency {
            Ok(())
        } else {
            Err(MoneyError::CurrencyMismatch {
                left: self.currency,
                right: other.currency,
            })
        }
    }

    pub fn checked_add(self, other: Money) -> Result<Money, MoneyError> {
        self.same(other)?;
        self.minor
            .checked_add(other.minor)
            .map(|m| Money::from_minor(m, self.currency))
            .ok_or(MoneyError::Overflow)
    }

    pub fn checked_sub(self, other: Money) -> Result<Money, MoneyError> {
        self.same(other)?;
        self.minor
            .checked_sub(other.minor)
            .map(|m| Money::from_minor(m, self.currency))
            .ok_or(MoneyError::Overflow)
    }

    pub fn checked_neg(self) -> Result<Money, MoneyError> {
        self.minor
            .checked_neg()
            .map(|m| Money::from_minor(m, self.currency))
            .ok_or(MoneyError::Overflow)
    }

    /// Multiplica por la razón `num/den` con redondeo explícito (comisiones, impuestos, FX).
    pub fn mul_ratio(self, num: i128, den: i128, mode: Rounding) -> Result<Money, MoneyError> {
        let m = div_round(
            self.minor.checked_mul(num).ok_or(MoneyError::Overflow)?,
            den,
            mode,
        )?;
        Ok(Money::from_minor(m, self.currency))
    }

    /// Aplica puntos base (1 bp = 0.01 %).
    pub fn bps(self, bps: i128, mode: Rounding) -> Result<Money, MoneyError> {
        self.mul_ratio(bps, 10_000, mode)
    }

    /// Convierte a otra moneda con una tasa racional `num/den` expresada en unidades
    /// mayores (p. ej. 1 USD = 17.0525 MXN -> num 170525, den 10000). Ajusta escalas.
    pub fn convert(
        self,
        to: Currency,
        rate_num: i128,
        rate_den: i128,
        mode: Rounding,
    ) -> Result<Money, MoneyError> {
        let from_s = self.currency.scale() as i32;
        let to_s = to.scale() as i32;
        let (mut num, mut den) = (rate_num, rate_den);
        let shift = to_s - from_s;
        let pow = 10i128
            .checked_pow(shift.unsigned_abs())
            .ok_or(MoneyError::Overflow)?;
        if shift >= 0 {
            num = num.checked_mul(pow).ok_or(MoneyError::Overflow)?;
        } else {
            den = den.checked_mul(pow).ok_or(MoneyError::Overflow)?;
        }
        let m = div_round(
            self.minor.checked_mul(num).ok_or(MoneyError::Overflow)?,
            den,
            mode,
        )?;
        Ok(Money::from_minor(m, to))
    }
}

/// División entera con redondeo declarado.
pub fn div_round(n: i128, d: i128, mode: Rounding) -> Result<i128, MoneyError> {
    if d == 0 {
        return Err(MoneyError::ZeroDenominator);
    }
    let q = n / d;
    let r = n % d;
    if r == 0 {
        return Ok(q);
    }
    let sign = if (n < 0) ^ (d < 0) { -1 } else { 1 };
    let away = match mode {
        Rounding::Down => false,
        Rounding::Up => true,
        Rounding::HalfEven => {
            let twice = r.unsigned_abs() * 2;
            let da = d.unsigned_abs();
            twice > da || (twice == da && q % 2 != 0)
        }
    };
    Ok(if away { q + sign } else { q })
}

impl fmt::Display for Money {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let scale = self.currency.scale() as usize;
        let abs = self.minor.unsigned_abs().to_string();
        let padded = format!("{abs:0>width$}", width = scale + 1);
        let (i, frac) = padded.split_at(padded.len() - scale);
        let sign = if self.minor < 0 { "-" } else { "" };
        if scale == 0 {
            write!(f, "{sign}{i} {}", self.currency.code())
        } else {
            write!(f, "{sign}{i}.{frac} {}", self.currency.code())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mxn(s: &str) -> Money {
        Money::parse(s, Currency::Mxn).unwrap()
    }

    #[test]
    fn parses_and_displays_exactly() {
        assert_eq!(mxn("1234.5").minor(), 123_450);
        assert_eq!(mxn("-0.07").to_string(), "-0.07 MXN");
        assert_eq!(
            Money::parse("0.00000001", Currency::Btc).unwrap().minor(),
            1
        );
        assert_eq!(
            Money::parse("1", Currency::Eth).unwrap().minor(),
            1_000_000_000_000_000_000
        );
    }

    #[test]
    fn rejects_garbage_and_excess_precision() {
        assert!(matches!(
            Money::parse("1.234", Currency::Mxn),
            Err(MoneyError::TooManyDecimals { .. })
        ));
        assert!(Money::parse("1e3", Currency::Usd).is_err());
        assert!(Money::parse("", Currency::Usd).is_err());
        assert!(Money::parse("--1", Currency::Usd).is_err());
    }

    #[test]
    fn refuses_mixing_currencies() {
        let usd = Money::parse("1", Currency::Usd).unwrap();
        assert!(matches!(
            mxn("1").checked_add(usd),
            Err(MoneyError::CurrencyMismatch { .. })
        ));
    }

    #[test]
    fn overflow_is_an_error_not_a_wrap() {
        let max = Money::from_minor(i128::MAX, Currency::Usd);
        assert_eq!(
            max.checked_add(Money::from_minor(1, Currency::Usd)),
            Err(MoneyError::Overflow)
        );
    }

    #[test]
    fn half_even_rounding() {
        assert_eq!(div_round(25, 10, Rounding::HalfEven).unwrap(), 2);
        assert_eq!(div_round(35, 10, Rounding::HalfEven).unwrap(), 4);
        assert_eq!(div_round(-25, 10, Rounding::HalfEven).unwrap(), -2);
        assert_eq!(div_round(26, 10, Rounding::Down).unwrap(), 2);
        assert_eq!(div_round(21, 10, Rounding::Up).unwrap(), 3);
        assert_eq!(
            div_round(1, 0, Rounding::Up),
            Err(MoneyError::ZeroDenominator)
        );
    }

    #[test]
    fn fx_conversion_adjusts_scale() {
        // 100.00 USD a 17.0525 MXN/USD = 1,705.25 MXN
        let usd = Money::parse("100", Currency::Usd).unwrap();
        let out = usd
            .convert(Currency::Mxn, 170_525, 10_000, Rounding::HalfEven)
            .unwrap();
        assert_eq!(out.to_string(), "1705.25 MXN");
        // 1,000.00 USD a USDC 1:1 sube de 2 a 6 decimales sin perder nada.
        let usdc = Money::parse("1000", Currency::Usd)
            .unwrap()
            .convert(Currency::Usdc, 1, 1, Rounding::HalfEven)
            .unwrap();
        assert_eq!(usdc.minor(), 1_000_000_000);
    }

    /// Ejemplo de la consulta RESICO del usuario. Es un caso de prueba de separación de
    /// conceptos, no una regla fiscal: retenciones vigentes se validan con asesor fiscal.
    #[test]
    fn invoice_example_keeps_vat_and_withholding_separate() {
        let base = mxn("100000");
        let iva = base.bps(1_600, Rounding::HalfEven).unwrap();
        let isr_ret = base.bps(125, Rounding::HalfEven).unwrap();
        let total_cfdi = base.checked_add(iva).unwrap();
        let cobrado = total_cfdi.checked_sub(isr_ret).unwrap();
        assert_eq!(iva, mxn("16000"));
        assert_eq!(total_cfdi, mxn("116000"));
        assert_eq!(isr_ret, mxn("1250"));
        assert_eq!(cobrado, mxn("114750"));
    }

    #[test]
    fn fee_split_never_creates_or_destroys_cents() {
        // Propiedad: para cualquier monto, comisión + neto == bruto (redondeo una sola vez).
        let mut seed: u64 = 0x2545_F491_4F6C_DD1D;
        for _ in 0..10_000 {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            let gross = Money::from_minor((seed % 10_000_000_000) as i128, Currency::Mxn);
            let bps = (seed % 500) as i128;
            let fee = gross.bps(bps, Rounding::HalfEven).unwrap();
            let net = gross.checked_sub(fee).unwrap();
            assert_eq!(net.checked_add(fee).unwrap(), gross);
            assert!(!fee.is_negative());
        }
    }
}
