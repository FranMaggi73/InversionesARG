# InversionesARG

[Versión completa en español](README.md)

A web page that explains, in plain Spanish and in actual money, how risky Argentine stocks, government bonds and CEDEARs (local certificates of foreign shares) are. It is written for people who have never invested. It does not predict or recommend anything.

**Live: <https://inversiones-arg-73.web.app>**

![With 100,000 pesos in Galicia, after one month you most commonly end up with between 86,400 and 121,000 pesos](nube/capturas/computadora.png)

## The story

It began as an XGBoost price predictor that seemed to work. It was being graded on dates it had already studied, it used data that was not yet public on the day, and it ignored trading fees.

Measured properly, once per quarter from 2010 to 2024 and only on unseen dates, it **did not beat always saying "up"**:

| | 2 weeks | 1 month |
|---|---|---|
| Model got the direction right | 50.0% | 54.2% |
| Always saying "up" | 56.0% | 58.9% |

Six attempts to improve it also failed, so the predictor was removed from the page. What did hold up was the range of likely outcomes: it promised to contain the result 80% of the time, and from 2010 to 2024 it did. In 2025–2026 that fell to 78% (2 weeks) and 74% (1 month), and the page says so.

## What it does now

- Covers 41 stocks, 10 dollar-denominated government bonds and 20 CEDEARs, compared against inflation and, where it applies, bank deposits and the dollar.
- Lists signals for and against each one, using the same published rules for all.
- Exports an Excel file designed so that a person, or an AI, can analyze it with nothing but that file.

## Technical highlights

- Static TypeScript page: no framework, no backend of its own, no API keys.
- Hand-written `.xlsx` writer, about 3 KB compressed, with no libraries.
- Stock splits are not mistaken for crashes. Python and TypeScript run the same test cases.
- Historical precedents come with a 95% margin. If the margin touches zero, the page says the difference is not clear.
- A test opens the page with the clock set 6 months, 1 year and 2 years ahead, with the price source both up and down.

## Limits

Prices come from [data912.com](https://data912.com), which is not an official source. Only companies still listed are included, which makes past results look better. Stock accounts and dividends come from the filings each company makes with Argentina's securities regulator (CNV) and cover the last four quarters; they are refreshed only when the site is published. Returns leave out taxes and fees. Stock returns include the dividends found in filings, and are labelled “at least” when a payment may be missing; CEDEAR returns leave them out. This is not financial advice.

Built with the help of AI agents (Claude), directed by the author. The page, the code comments and the [full study](investigacion/RESULTADOS.md) are in Spanish.
