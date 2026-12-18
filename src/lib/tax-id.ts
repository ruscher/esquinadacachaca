// Brazilian taxpayer ids: check digits only, no lookup.

/**
 * Validates a CPF (11 digits) or CNPJ (14 characters, numeric or the
 * alphanumeric format in force since July 2026: letters weigh charCode - 48).
 * Returns the normalized id (digits and uppercase letters) or null.
 */
export function normalizeTaxId(input: string): string | null {
  const value = input.toUpperCase().replace(/[.\-/\s]/g, "");
  if (/^\d{11}$/.test(value)) return validCpf(value) ? value : null;
  if (/^[0-9A-Z]{12}\d{2}$/.test(value)) return validCnpj(value) ? value : null;
  return null;
}

export function validCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const digits = [...cpf].map(Number);
  for (const length of [9, 10]) {
    const sum = digits.slice(0, length).reduce((total, digit, index) => total + digit * (length + 1 - index), 0);
    const check = ((sum * 10) % 11) % 10;
    if (check !== digits[length]) return false;
  }
  return true;
}

function validCnpj(cnpj: string): boolean {
  if (/^(\d)\1{13}$/.test(cnpj)) return false;
  const values = [...cnpj].map((char) => char.charCodeAt(0) - 48);
  const weights = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  for (const length of [12, 13]) {
    const sum = values.slice(0, length).reduce((total, value, index) => total + value * (weights[index + 13 - length] ?? 0), 0);
    const remainder = sum % 11;
    const check = remainder < 2 ? 0 : 11 - remainder;
    if (check !== values[length]) return false;
  }
  return true;
}
