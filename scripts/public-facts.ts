/**
 * External numeric claims are limited to these reviewed passages. Each short
 * excerpt has a single canonical URL and access date. No network is needed in CI.
 */
const accessed = '2026-12-18'
const analysis =
  'https://www.bers.nyc.gov/assets/dep/downloads/pdf/water/stormwater/2024-stormwater-analysis-report.pdf'
const globalStudy =
  'https://repository.tudelft.nl/file/File_0e7d8de9-fa4b-4893-af18-765a13c9cdac#page=4'
const nycha =
  'https://www.nyc.gov/site/dep/news/25-031/mayor-adams-nyc-department-environmental-protection-delivered-historic-progress-climate'
const ida =
  'https://www.nyc.gov/site/em/about/press-releases/20210902_pr_nycem_updates-new-yorkers-on--response-to-flash-flooding.page'
const belowGrade =
  'https://www.nyc.gov/assets/cdbgdr/documents/nyc-hurricane-ida-action-plan-08-26-22.pdf#page=25'
function source(url: string, quote: string, scope: string) {
  return { url, accessed, quote, scope }
}
export const publications = {
  newSewers: source(
    analysis + '#page=10',
    'new sewer construction citywide is set to capture 1.75 inches of rainfall per hour',
    'NYC DEP design level for new construction, not measured capacity at this block.',
  ),
  priority: source(
    analysis + '#page=8',
    'roughly $1 billion per year, it would take approximately 30 years',
    'Priority areas citywide at the stated capital spending rate.',
  ),
  pilot: source(
    nycha,
    'at a cost of $6 million, at the NYCHA South Jamaica Houses',
    'Separate built project used for budget context only.',
  ),
  pilotStorage: source(
    nycha,
    'capture 330,000 gallons per rain event',
    'Reported storage capacity, not a measured reduction in Hollis.',
  ),
  idaRain: source(
    ida,
    'Central Park broke its all-time 1-hour rainfall rate with 3.15 inches of rain',
    'New York City Emergency Management, September 2021.',
  ),
  idaDate: source(ida, 'September 2, 2021', 'Date of the bulletin about the preceding day.'),
  lives: source(
    belowGrade,
    'PTC Ida took the lives of 13 NYC residents, 11 of whom were residents of cellar or basement subgrade apartments.',
    'New York City disaster recovery action plan, citywide.',
  ),
  exposure: source(
    globalStudy,
    '1.81 billion people (23% of world population) are directly exposed to 1-in-100-year floods',
    'Rentschler, Salhab and Jafino. Includes more than rainfall-driven flooding.',
  ),
}
