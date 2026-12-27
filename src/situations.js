// What goes wrong in real life, by topic. The topics come from the user's words and from the code.
const TOPICS = [
  ['money', /\b(money|prices?|pricing|discounts?|tax(es)?|vat|invoices?|bills?|billing|tips?|salary|salaries|wages?|payments?|refunds?|cents?|currency|currencies|dollars?|euros?|budgets?|cash|costs?|loans?|interest|rent)\b|[$€£₹]/i,
    'Money: an amount that ends in exactly half a cent (25% off 10.02 is 7.515), shares that do not divide evenly (10.00 for 3 people), zero, and a very large amount. Decide which rounding the user would expect.'],
  ['dates', /\b(dates?|days?|months?|years?|weeks?|calendars?|birthdays?|deadlines?|schedules?|time ?zones?|leap|age|due|datetime|timestamps?)\b/i,
    'Dates: 29 February, the last day of a month plus one month, a change of year, the day the clocks change, and a date that does not exist.'],
  ['files', /\b(files?|csv|json|xml|yaml|folders?|director(y|ies)|uploads?|logs?|spreadsheets?|open\(|readfile\w*|writefile\w*)\b/i,
    'Files: a missing file, an empty file, damaged content, an extra empty line at the end, a file with a hidden mark (U+FEFF) at the start as Excel makes it (in Python, encoding="utf-8-sig" reads both), and names with spaces or accents. Use temporary files. In Python use tempfile.mkstemp, because Windows can block a temporary folder made by Python.'],
  ['saving', /\b(saves?|saving|updates?|overwrit\w*|backups?|history|settings|append\w*)\b/i,
    'Saving: doing it twice, a target file that is open in Excel or write-protected, and stopping halfway. The old data must not be lost.'],
  ['text', /\b(names?|text|strings?|words?|emails?|e-mails?|addresses|search|usernames?|passwords?|titles?|slugs?|phones?|forms?|user input)\b/i,
    'Text from people: empty text, only spaces, accents and emoji such as "Zoë 🎉", leading zeros, and very long text.'],
  ['lists', /\b(lists?|sort(s|ed|ing)?|rank(s|ed|ing)?|average|mean|median|totals?|sums?|items?|rows?|top \d+|duplicates?|unique)\b/i,
    'Lists: an empty list, one item, items that are equal, and the same item twice.'],
  ['numbers', /\b(numbers?|percent(age)?s?|rates?|ratios?|divide[ds]?|calculat\w*|convert\w*|units?|temperature|weight|distance|speed)\b|%/i,
    'Numbers: zero, negative numbers, decimals such as 0.1 + 0.2, values exactly at a limit and just beside it, and text where a number belongs.'],
  ['web', /\b(api|https?|requests?|responses?|servers?|endpoints?|downloads?|webhooks?|url)\b/i,
    'Web answers: no answer, an error answer, and an answer with missing parts. Use pretend answers, never the real internet.'],
];

// Where the code should be saved says nothing about what it works with.
const PLACE = /\b(new|separate)\s+(sub)?(folder|directory|file)\b(\s+(called|named)\s+\S+)?|\b(in|into|inside|under|create|make)\s+((a|an|the|my)\s+)?(sub)?(folder|directory|file)\s+(called|named)\s+\S+/gi;
// At most three topics. What the user wrote counts before what the code says.
export function topicsOf(words, code = '', max = 3) {
  const hits = text => TOPICS.filter(t => t[1].test(text)).map(t => t[0]), first = hits((words ?? '').replace(PLACE, ' '));
  return [...new Set([...first, ...hits(code ?? '')])].slice(0, max);
}
export const cases = topics => TOPICS.filter(t => topics.includes(t[0])).map(t => t[2]);
