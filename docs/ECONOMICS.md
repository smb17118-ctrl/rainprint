# What a dollar of avoided damage means

All money in Rainprint is **planning-level, order of magnitude**. A difference between two model runs is an estimate of direct loss avoided during one event. It cannot be read as a return on investment.

## From street depth to a loss proxy

1. Give each main building the highest simulated depth along its outside perimeter. Use the footprint once. Assign the residential class to buildings associated with residential units. Use the commercial class as a proxy for all other main buildings. The municipal data do not provide a reliable inventory of finished first floors or exposed property contents for this purpose.
2. Apply the same hypothetical opening height to the baseline and plan. The lower-loss case assumes 12 in, the middle case 4 in and the more exposed case 1 in. These are sensitivity choices, with **no** survey of thresholds or proof of indoor flooding. If exterior depth does not exceed an opening, assign zero. Otherwise use the excess as the input depth.
3. Interpolate linearly between published North American depth–damage fractions, holding the final fraction above 6 m. The nonzero intercept just above contact is intentional. The [JRC method, pp. 13 and 20 of the PDF](https://publications.jrc.ec.europa.eu/repository/bitstream/JRC105688/global_flood_depth-damage_functions__10042017.pdf#page=20) describes basement exposure in US data. We do not apply another basement cost multiplier.
4. Multiply by footprint area and the US building-based maximum loss for structure and contents in 2010 euros per square metre. Convert at [1.3261 USD/EUR for 2010](https://fred.stlouisfed.org/data/AEXUSEU) and use [BLS national annual CPI-U](https://www.bls.gov/regions/northeast/data/consumerpriceindex_us_table.htm) of 218.056 and 321.943 to express 2010 dollars in approximate 2025 purchasing power. The latter is the published annual figure with October unavailable. Consumer prices approximate inflation and do not track construction bids.
5. Subtract plan loss from baseline loss **in the same case**. Sort the paired differences when presenting a range. A lower exposure assumption does not guarantee a smaller marginal benefit. Negative savings are possible.

The [source excerpt](../results/damage.json) records cell addresses, curves, values and the SHA-256 of the [JRC workbook](https://publications.jrc.ec.europa.eu/repository/bitstream/JRC105688/copy_of_global_flood_depth-damage_functions__30102017.xlsx). The [extraction script](../data-pipeline/damage.py) checks these fields before rebuilding the excerpt. Values are continental means and national proxies. They are not a New York insurance, appraisal or claims model. No losses are monetized for transport, health, fatalities, displacement or business interruption. Arterial access and basement exposure remain separate indicators.

## Changes in exposure

The [design comparison](DESIGN_RESULTS.md) matches the same main building before and after each fixed plan using the maximum unrounded solver depth along its perimeter over the event. At each threshold we count buildings above or at the threshold in both runs, those newly reaching it, and those falling below it. A main footprint counts once even when it shares a cell with a neighbor. The residential and below-grade columns use 12 inches. The median absolute shift is calculated only among buildings that changed sides. No addresses or building-level results are exported.

These comparisons depend on the chosen depth threshold. Lower modeled exterior water does not demonstrate prevented damage or water entry. Even an unchanged exterior count can conceal changes of depth, time and velocity.

## Why a small change can move a large dollar amount

The North American curves have a positive intercept. At exactly the assumed height of an opening we assign zero damage. Just above it, we use the first published ordinate plus the increment from interpolation. The first dollar of loss can therefore stand for a substantial fraction of the whole building value. A small change of depth can also shift estimated loss while leaving the number of buildings with a foot of exterior water unchanged.

For each building and each assumed opening height, let `x` be the simulated maximum water level above that opening, `V` the footprint value and `f(0)` the first tabulated fraction. For positive `x` we split the original loss into `V × f(0)` for entry and `V × (f(x) − f(0))` for additional depth. Both terms are zero for dry openings. Sum each term over the same buildings, then subtract the plan sum from the baseline sum. A building above the opening in both runs contributes zero to the entry difference. A newly affected building has a negative entry contribution.

The [event table](DESIGN_RESULTS.md#what-causes-the-estimated-savings) identifies cases dominated by this step. The first-contact amount is part of the original curve. Removing it would change the model and would require a new justification. The decomposition shows why a reported dollar benefit can be fragile even when the numerical solver is stable.

## Residential peak changes

We compare the two exterior maxima at each main residential footprint, allowing the maximum to occur at different times or on different edges. A drop of at least one inch is counted even if both runs exceed a foot. A rise of the same size is counted separately. The [table](DESIGN_RESULTS.md#how-far-do-residential-peaks-move) also shows half and twice that cutoff. These descriptive bands were added after examining the results. They have no regulatory status. We apply them to the full-precision peak rasters. The rounded animation would miss some changes. No household identities or building-specific loss estimates are reported.
