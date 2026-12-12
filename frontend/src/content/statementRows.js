/**
 * Row definitions for the company statement tables. `formula` is EXACTLY how ECONEX computes the
 * row (ml-service/src/fundamentals/presentation.py); `plain` is the everyday meaning. Both are shown
 * on hover, so every number on the page can be checked.
 * kind: money (shown in ₹ crore) · pct (fraction → %) · days · ratio · rupee (per share).
 */
export const PL_STANDARD = [
  { key: 'sales', label: 'Sales', kind: 'money', formula: 'Operating revenue as published', plain: 'Money received from selling products and services.' },
  { key: 'expenses', label: 'Expenses', kind: 'money', formula: 'Total expenses, including depreciation', plain: 'Everything spent to run the business.' },
  { key: 'operatingProfit', label: 'Operating profit', kind: 'money', bold: true, formula: 'Sales − Expenses', plain: 'What the main business earned before interest, other income and tax.' },
  { key: 'opm', label: 'OPM %', kind: 'pct', formula: 'Operating profit ÷ Sales', plain: 'Operating profit margin: how many rupees of every ₹100 of sales are left as operating profit.' },
  { key: 'otherIncome', label: 'Other income (net)', kind: 'money', formula: 'Profit before tax − Operating profit + Interest', plain: 'Income from outside the main business, such as interest on cash or gains on investments (net of one-off items).' },
  { key: 'interest', label: 'Interest', kind: 'money', formula: 'Interest expense', plain: 'Interest paid on borrowings.' },
  { key: 'depreciation', label: 'Depreciation (in expenses)', kind: 'money', muted: true, formula: 'Depreciation and amortisation; already included in Expenses', plain: 'The yearly “wear and tear” cost of machines and buildings.' },
  { key: 'pbt', label: 'Profit before tax', kind: 'money', bold: true, formula: 'As published (= Operating profit + Other income − Interest)', plain: 'Profit before paying income tax.' },
  { key: 'taxPct', label: 'Tax %', kind: 'pct', formula: 'Tax ÷ Profit before tax', plain: 'Share of profit paid as tax.' },
  { key: 'netProfit', label: 'Net profit', kind: 'money', bold: true, formula: 'Profit attributable to the company’s shareholders (after minority interest)', plain: 'What is finally left for the shareholders.' },
  { key: 'eps', label: 'EPS in ₹', kind: 'rupee', formula: 'Net profit ÷ shares outstanding', plain: 'Earnings per share: profit earned by one share.' },
];

export const PL_FINANCIAL = [
  { key: 'interestEarned', label: 'Interest earned', kind: 'money', formula: 'Interest income as published', plain: 'Interest the bank or lender earns on loans and investments.' },
  { key: 'interestPaid', label: 'Interest paid', kind: 'money', formula: 'Interest expense as published', plain: 'Interest it pays on deposits and borrowings.' },
  { key: 'netInterestIncome', label: 'Net interest income', kind: 'money', bold: true, formula: 'Interest earned − Interest paid', plain: 'The lender’s core earnings: what it earns on money minus what the money costs.' },
  { key: 'netRevenue', label: 'Net revenue', kind: 'money', formula: 'Operating revenue as published (net interest income + fees and other income)', plain: 'All income after the cost of money.' },
  { key: 'costsAndProvisions', label: 'Costs & provisions', kind: 'money', formula: 'Net revenue − Profit before tax', plain: 'Staff, offices, technology, and money set aside for loans that may not be repaid.' },
  { key: 'pbt', label: 'Profit before tax', kind: 'money', bold: true, formula: 'As published', plain: 'Profit before paying income tax.' },
  { key: 'taxPct', label: 'Tax %', kind: 'pct', formula: 'Tax ÷ Profit before tax', plain: 'Share of profit paid as tax.' },
  { key: 'netProfit', label: 'Net profit', kind: 'money', bold: true, formula: 'Profit attributable to the company’s shareholders', plain: 'What is finally left for the shareholders.' },
  { key: 'eps', label: 'EPS in ₹', kind: 'rupee', formula: 'Net profit ÷ shares outstanding', plain: 'Earnings per share: profit earned by one share.' },
];

export const DIVIDEND_ROW = { key: 'dividendPayout', label: 'Dividend payout %', kind: 'pct', formula: 'Dividends paid ÷ Net profit', plain: 'Share of profit paid to shareholders as cash dividends.' };

export const BALANCE_SHEET = [
  { key: 'equityCapital', label: 'Equity capital', kind: 'money', formula: 'Share capital at face value', plain: 'The owners’ original money, counted at the face value of the shares.' },
  { key: 'reserves', label: 'Reserves', kind: 'money', formula: 'Shareholders’ equity − Equity capital', plain: 'Profits kept in the business over the years (plus share premium).' },
  { key: 'minorityInterest', label: 'Minority interest', kind: 'money', formula: 'Part of subsidiaries owned by others', plain: 'The share of subsidiaries that belongs to outside investors.' },
  { key: 'borrowings', label: 'Borrowings', kind: 'money', formula: 'Total debt (incl. lease liabilities)', plain: 'Money borrowed from banks and bond holders.' },
  { key: 'otherLiabilities', label: 'Other liabilities', kind: 'money', formula: 'Total liabilities − Borrowings', plain: 'Bills to suppliers, advances from customers, provisions, deposits (for banks) and so on.' },
  { key: 'total', label: 'Total liabilities', kind: 'money', bold: true, formula: 'Equity + Minority interest + All liabilities = Total assets', plain: 'Everything the company owes, including to its owners. Always equals total assets.' },
  { key: 'fixedAssets', label: 'Fixed assets', kind: 'money', formula: 'Property, plant & equipment − Work in progress + Goodwill and intangibles', plain: 'Land, buildings, machines, brands and licences in use.' },
  { key: 'cwip', label: 'CWIP', kind: 'money', formula: 'Capital work in progress', plain: 'Plants and projects still being built.' },
  { key: 'investments', label: 'Investments', kind: 'money', formula: 'Financial investments + long-term equity investments', plain: 'Shares, bonds and stakes in other companies.' },
  { key: 'otherAssets', label: 'Other assets', kind: 'money', formula: 'Total assets − Fixed assets − CWIP − Investments', plain: 'Cash, stock, money owed by customers, loans given (for lenders) and so on.' },
  { key: 'total', label: 'Total assets', kind: 'money', bold: true, formula: 'Total assets as published', plain: 'Everything the company owns.' },
];

export const CASH_FLOW = [
  { key: 'operating', label: 'Cash from operating activity', kind: 'money', formula: 'Operating cash flow as published', plain: 'Cash the business actually generated from its day-to-day work.' },
  { key: 'investing', label: 'Cash from investing activity', kind: 'money', formula: 'Investing cash flow as published', plain: 'Cash spent on (−) or received from (+) plants, acquisitions and investments.' },
  { key: 'financing', label: 'Cash from financing activity', kind: 'money', formula: 'Financing cash flow as published', plain: 'Cash raised from (+) or paid back to (−) lenders and shareholders, including dividends.' },
  { key: 'net', label: 'Net cash flow', kind: 'money', bold: true, formula: 'Change in cash during the year', plain: 'How much the cash balance went up or down.' },
  { key: 'capex', label: 'Capital expenditure', kind: 'money', formula: 'Money spent on property, plant and equipment', plain: 'Investment in new plants, machines and offices.' },
  { key: 'freeCashFlow', label: 'Free cash flow', kind: 'money', formula: 'Operating cash flow − Capital expenditure', plain: 'Cash left after keeping the business running and growing.' },
  { key: 'cfoToEbitda', label: 'CFO / EBITDA', kind: 'pct', formula: 'Operating cash flow ÷ (Operating profit + Depreciation)', plain: 'How much of the profit really came in as cash. Near or above 100% is healthy.' },
];

export const EFFICIENCY = [
  { key: 'debtorDays', label: 'Debtor days', kind: 'days', formula: 'Receivables ÷ Sales × 365', plain: 'Average days customers take to pay.' },
  { key: 'inventoryDays', label: 'Inventory days', kind: 'days', formula: 'Inventory ÷ Cost of goods × 365', plain: 'Average days goods sit in stock before being sold.' },
  { key: 'payableDays', label: 'Days payable', kind: 'days', formula: 'Accounts payable ÷ Cost of goods × 365', plain: 'Average days the company takes to pay its suppliers.' },
  { key: 'cashConversionCycle', label: 'Cash conversion cycle', kind: 'days', bold: true, formula: 'Debtor days + Inventory days − Days payable', plain: 'Days between paying suppliers and getting paid by customers. Lower (even negative) is better.' },
  { key: 'workingCapitalDays', label: 'Working capital days', kind: 'days', formula: '(Current assets − Current liabilities) ÷ Sales × 365', plain: 'Money tied up in running the business, in days of sales.' },
];

export const RETURN_ROWS = [
  { key: 'roce', label: 'ROCE %', kind: 'pct', formula: 'EBIT ÷ (Total assets − Current liabilities)', plain: 'Return on capital employed: profit earned on all the money used in the business.' },
  { key: 'roe', label: 'ROE %', kind: 'pct', formula: 'Net profit ÷ average shareholders’ equity', plain: 'Return on equity: profit earned on the owners’ money.' },
];

/** The nine headline numbers at the top of the company page. */
export const SUMMARY_TILES = [
  { key: 'marketCap', label: 'Market cap', kind: 'moneyCr', plain: 'What the whole company is worth on the stock market today.' },
  { key: 'price', label: 'Current price', kind: 'rupee', plain: 'Price of one share.' },
  { key: 'highLow', label: 'High / Low', kind: 'highLow', plain: 'Highest and lowest share price in the last 52 weeks.' },
  { key: 'pe', label: 'Stock P/E', kind: 'ratio', plain: 'How many rupees you pay for ₹1 of yearly profit. Lower can mean cheaper, or that the market expects less growth.' },
  { key: 'bookValue', label: 'Book value', kind: 'rupee', plain: 'Owners’ money in the company per share, as per the accounts.' },
  { key: 'dividendYield', label: 'Dividend yield', kind: 'pct2', plain: 'Yearly cash dividend as a % of the share price.' },
  { key: 'roce', label: 'ROCE', kind: 'pct', plain: 'Profit earned on all the money used in the business.' },
  { key: 'roe', label: 'ROE', kind: 'pct', plain: 'Profit earned on the owners’ money.' },
  { key: 'faceValue', label: 'Face value', kind: 'rupee', plain: 'The nominal value printed on one share (not its market price).' },
];
