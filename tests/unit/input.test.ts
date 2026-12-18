import { describe, expect, test } from "vitest";
import { normalizeTaxId } from "../../src/lib/checkout";
import { toCsv } from "../../src/lib/csv";
import { centsToInput, parseMoney, slugify } from "../../src/lib/format";
import { plainText, renderRichText } from "../../src/lib/richtext";

describe("taxpayer ids", () => {
  // Valid ids computed by hand with the Receita Federal check-digit rules; the
  // alphanumeric CNPJ is the example published in Receita's 2024 technical note.
  test.each([
    ["529.982.247-25", "52998224725"],
    ["52998224725", "52998224725"],
    ["11.222.333/0001-81", "11222333000181"],
    ["12.ABC.345/01DE-35", "12ABC34501DE35"],
    ["12.abc.345/01de-35", "12ABC34501DE35"],
  ])("accepts %s", (input, normalized) => {
    expect(normalizeTaxId(input)).toBe(normalized);
  });

  test.each(["529.982.247-24", "111.111.111-11", "11.222.333/0001-82", "12.ABC.345/01DE-36", "123", "", "529982247250", "AB.CDE.FGH/IJKL-MN"])(
    "refuses %s",
    (input) => {
      expect(normalizeTaxId(input)).toBeNull();
    },
  );
});

describe("money", () => {
  test.each([
    ["49,90", 4990],
    ["R$ 1.234,56", 123456],
    ["350", 35000],
    ["0,5", 50],
  ])("parses %s", (input, cents) => {
    expect(parseMoney(input)).toBe(cents);
  });

  test.each(["", "abc", "1,234", "-5", "1.2.3,4,5", "1.000.000,00", "99999999999"])("refuses %s", (input) => {
    expect(parseMoney(input)).toBeNull();
  });

  test("form value round trip over generated amounts", () => {
    let seed = 7;
    for (let index = 0; index < 2000; index += 1) {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      const cents = seed % 100_000_000;
      expect(parseMoney(centsToInput(cents))).toBe(cents);
    }
  });
});

describe("rich text from the admin panel", () => {
  // Each row: hostile input and a raw fragment that would make it live HTML.
  test.each([
    ["<script>alert(1)</script>", "<script"],
    ['<img src=x onerror="alert(1)">', "<img"],
    ["[clique](javascript:alert(1))", 'href="javascript'],
    ["[clique](//evil.example/x)", 'href="//'],
    ['[x](https://ok.example/"onmouseover=alert(1))', '"onmouseover'],
  ])("neutralizes %s", (input, live) => {
    expect(renderRichText(input)).not.toContain(live);
  });

  test("renders the supported markup", () => {
    const html = renderRichText("## Título\n\nTexto **forte** e *leve*.\n\n- um\n- dois\n\n> Citação\n\n[site](https://example.com) e [contato](/contato)");
    expect(html).toContain("<h2>Título</h2>");
    expect(html).toContain("<strong>forte</strong>");
    expect(html).toContain("<em>leve</em>");
    expect(html).toContain("<ul><li>um</li><li>dois</li></ul>");
    expect(html).toContain("<blockquote>");
    expect(html).toContain('<a href="https://example.com" rel="noopener noreferrer" target="_blank">site</a>');
    expect(html).toContain('<a href="/contato">contato</a>');
  });

  test("plain text for meta descriptions is bounded", () => {
    expect(plainText("## Olá\n\n**Mundo** [link](https://x.y)", 160)).toBe("Olá Mundo link");
    expect(plainText("palavra ".repeat(60), 50).length).toBeLessThanOrEqual(50);
  });
});

describe("exports and slugs", () => {
  test("CSV cells cannot start formulas", () => {
    const csv = toCsv(["a"], [['=HYPERLINK("x")'], ["+1"], ["@cmd"], ["normal; com ponto e vírgula"]]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'+1");
    expect(csv).toContain("'@cmd");
    expect(csv).toContain('"normal; com ponto e vírgula"');
  });

  test.each([
    ["Comida Brasileira & Cachaça!", "comida-brasileira-cachaca"],
    ["  Ação  Ímpar  ", "acao-impar"],
  ])("slugify %s", (input, slug) => {
    expect(slugify(input)).toBe(slug);
  });
});
