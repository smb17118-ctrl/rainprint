# How much water remains after the rain stops?

In all 4 design storms, the baseline volume of deep water beside buildings peaked **8 to 10 minutes after the rain stopped**. At minute 180, 60.6% to 91.7% of that maximum remained.

Within each storm, extending the window leaves the ranking by peak reduction unchanged. The ranking by volume-hours changes in the extreme and Ida-like cases.

These are additional model runs. The [original comparison](DESIGN_RESULTS.md) stops at the end of the design rainfall. We kept the plans, drainage parameters and 4 m mesh fixed, then allowed each adaptive GPU run to continue for 120 minutes with no rain. All differences on this page pair GPU runs. The [analysis plan](AFTER_RAIN.md) was recorded before the extensions. We did not change the search or the field scores.

![Four design storms shown as curves of deep water beside buildings and reductions at the same minute, with the end of rainfall marked.](media/after-rain.svg)

The left column shows the simultaneous volume at least one foot deep beside buildings. It can grow while total water falls as water moves to low streets. The right column subtracts the plan volume from the unmodified case at each minute. A dip below zero means that more water met the exposure criterion with the plan. Neither curve measures inflow to a building.

## Does the hour include the peak?

The first two volume columns compare the maximum through minute 60 with the maximum through minute 180. Delay is measured from the end of rainfall. The last column divides the final exposure by the extended peak. Water can move into or out of the counted cells. These ratios cannot track the fate of particular drops.

| Design | in/h | First hour, m³ | Full window, m³ | Peak min | Delay, min | Increase | End, m³ | Remaining |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Limited | 1.77 | 18,119.2 | 18,779.5 | 69 | 9 | 3.6% | 17,225.3 | 91.7% |
| Moderate | 2.13 | 26,277.0 | 27,629.7 | 70 | 10 | 5.1% | 22,914.1 | 82.9% |
| Extreme | 3.66 | 80,875.7 | 83,914.8 | 68 | 8 | 3.8% | 51,662.9 | 61.6% |
| Ida-like | 3.15 | 60,664.9 | 63,649.2 | 69 | 9 | 4.9% | 38,577.4 | 60.6% |

### What changes while the site drains?

Compare the unmodified site at the end of rain with the same site at the peak of exposure. **Surface water** includes all modeled overland water. **Exposure** counts only deep perimeter cells. Both use cubic meters. A fall in the first quantity can coincide with a rise in the second. Routing concentrates water in low points, and the full depth of a perimeter cell enters the exposure count when it crosses the threshold.

| Design | Surface at rain end | Surface at exposure peak | Change in surface | Change in exposure | Surface at end |
| --- | ---: | ---: | ---: | ---: | ---: |
| Limited | 243,252 | 201,443 | -41,809.1 | +660.3 | 124,809 |
| Moderate | 311,453 | 259,722 | -51,730.9 | +1,352.6 | 141,697 |
| Extreme | 623,551 | 559,727 | -63,824.0 | +3,039.2 | 256,544 |
| Ida-like | 519,706 | 457,465 | -62,241.5 | +2,984.3 | 197,180 |

These changes do not give individual outlet flows. A full water budget would also track storage, infiltration, boundary flow and drainage during the dry period.

## Does a longer window change the choice?

For each option, subtract its maximum from the unmodified maximum within that window. A larger positive cut is favorable. Each margin gives the surface and roof cut minus the sewer cut, in cubic meters. The capital budgets match at middle prices. Annual maintenance differs.

| Design | Surface, 1 h | Sewer, 1 h | Margin | Larger cut | Surface, 3 h | Sewer, 3 h | Margin | Larger cut |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
| Limited | 323.4 | 55.8 | +267.6 | Surface | 393.7 | 152.4 | +241.3 | Surface |
| Moderate | 582.0 | 396.0 | +186.0 | Surface | 632.6 | 602.2 | +30.4 | Surface |
| Extreme | 594.1 | 842.4 | -248.3 | Sewer | 612.0 | 976.0 | -364.0 | Sewer |
| Ida-like | 654.3 | 789.7 | -135.4 | Sewer | 588.3 | 923.2 | -334.9 | Sewer |

The Moderate case has the smallest margin over the extended window. The absolute gap is **30.4 m³**, or 0.110% of baseline peak exposure. One fully open perimeter cell crossing the one-foot threshold contributes about 4.88 m³ at entry. Small differences can depend on how a curb, inlet or wet cell is represented. The arithmetic ordering alone cannot justify a construction decision.

### Count the hours of exposure

The trapezoidal integral uses each minute from zero through the specified horizon. Each reduction subtracts the integral of the plan from the baseline integral. A sustained reduction counts more than a brief one of equal size. These quantities have units of m³·h. Both extended measures favor the same plan within each storm.

Each column gives the cut since the start of the storm. The two full-budget options are compared in the last column for each window. The longer period includes the first hour.

| Design | Starter, 1 h | Surface, 1 h | Sewer, 1 h | Larger cut | Starter, 3 h | Surface, 3 h | Sewer, 3 h | Larger cut |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
| Limited | 89.1 | 131.6 | 9.5 | Surface | 504.1 | 739.5 | 169.8 | Surface |
| Moderate | 119.9 | 190.5 | 56.2 | Surface | 551.9 | 924.5 | 572.8 | Surface |
| Extreme | 178.5 | 319.7 | 263.2 | Surface | 662.3 | 1,389.9 | 3,471.0 | Sewer |
| Ida-like | 165.5 | 292.3 | 207.0 | Surface | 653.6 | 1,324.6 | 2,719.1 | Sewer |

**Extreme**. During the dry period alone, the surface plan avoided 1,070.1 m³·h and the sewer plan avoided 3,207.8 m³·h. The surface plan led at the end of the first hour. The sewer plan led from minute **71** onward.

**Ida-like**. During the dry period alone, the surface plan avoided 1,032.3 m³·h and the sewer plan avoided 2,512.1 m³·h. The surface plan led at the end of the first hour. The sewer plan led from minute **77** onward.

The crossover minute is the first whole minute after which the same option stays ahead in cumulative exposure avoided through the end of the run. It depends on these particular layouts and the assumed availability of downstream capacity.

### Check the timing of each layout

All volumes below are in m³. The last columns compare two definitions. **Peak cut** subtracts the separate peaks. **Simultaneous cut** compares the two runs at the unmodified peak minute. The starter is a smaller phase of the surface plan. Its budget differs.

| Design | Layout | First hour | Full window | Peak min | End | Peak cut | Simultaneous cut |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Limited | Baseline | 18,119.2 | 18,779.5 | 69 | 17,225.3 | 0.0 | 0.0 |
| Limited | Starter | 17,893.8 | 18,536.1 | 67 | 17,029.7 | 243.5 | 254.0 |
| Limited | Surface | 17,795.8 | 18,385.9 | 66 | 16,955.7 | 393.7 | 426.3 |
| Limited | Sewer | 18,063.4 | 18,627.2 | 67 | 17,184.9 | 152.4 | 175.7 |
| Moderate | Baseline | 26,277.0 | 27,629.7 | 70 | 22,914.1 | 0.0 | 0.0 |
| Moderate | Starter | 25,941.6 | 27,321.9 | 71 | 22,742.6 | 307.7 | 309.9 |
| Moderate | Surface | 25,695.1 | 26,997.1 | 71 | 22,674.1 | 632.6 | 638.0 |
| Moderate | Sewer | 25,881.1 | 27,027.4 | 70 | 22,868.3 | 602.2 | 602.2 |
| Extreme | Baseline | 80,875.7 | 83,914.8 | 68 | 51,662.9 | 0.0 | 0.0 |
| Extreme | Starter | 80,567.3 | 83,631.1 | 68 | 51,427.6 | 283.7 | 283.7 |
| Extreme | Surface | 80,281.6 | 83,302.9 | 68 | 51,170.3 | 612.0 | 612.0 |
| Extreme | Sewer | 80,033.3 | 82,938.9 | 68 | 49,447.6 | 976.0 | 976.0 |
| Ida-like | Baseline | 60,664.9 | 63,649.2 | 69 | 38,577.4 | 0.0 | 0.0 |
| Ida-like | Starter | 60,336.1 | 63,357.3 | 69 | 38,457.3 | 291.9 | 291.9 |
| Ida-like | Surface | 60,010.6 | 63,060.9 | 69 | 38,410.3 | 588.3 | 588.3 |
| Ida-like | Sewer | 59,875.2 | 62,725.9 | 69 | 38,244.5 | 923.2 | 923.2 |

### Check the low street

At 183rd St and 90th Ave, the baseline street depth peaks after the rain in all 4 cases. Depths below are modeled meters above the street at this one sensor location. The last column subtracts the plan’s full-window maximum depth from the baseline maximum. Design rain has no paired observation. See [observed events](VALIDATION.md) for the size and direction of errors against FloodNet.

| Design | Layout | First hour, m | Full window, m | Peak min | End, m | Peak cut, m |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Limited | Baseline | 0.233 | 0.292 | 67 | 0.000 | 0.000 |
| Limited | Starter | 0.211 | 0.264 | 66 | 0.000 | 0.028 |
| Limited | Surface | 0.177 | 0.224 | 66 | 0.000 | 0.069 |
| Limited | Sewer | 0.151 | 0.182 | 64 | 0.000 | 0.111 |
| Moderate | Baseline | 0.670 | 0.841 | 73 | 0.000 | 0.000 |
| Moderate | Starter | 0.642 | 0.807 | 73 | 0.000 | 0.034 |
| Moderate | Surface | 0.608 | 0.763 | 73 | 0.000 | 0.078 |
| Moderate | Sewer | 0.565 | 0.698 | 72 | 0.000 | 0.143 |
| Extreme | Baseline | 1.536 | 1.719 | 77 | 0.778 | 0.000 |
| Extreme | Starter | 1.520 | 1.708 | 77 | 0.749 | 0.012 |
| Extreme | Surface | 1.507 | 1.694 | 77 | 0.698 | 0.026 |
| Extreme | Sewer | 1.491 | 1.667 | 76 | 0.193 | 0.052 |
| Ida-like | Baseline | 1.313 | 1.438 | 78 | 0.000 | 0.000 |
| Ida-like | Starter | 1.303 | 1.421 | 78 | 0.000 | 0.017 |
| Ida-like | Surface | 1.295 | 1.401 | 78 | 0.000 | 0.037 |
| Ida-like | Sewer | 1.287 | 1.365 | 76 | 0.000 | 0.073 |

## How closely does the first hour reproduce the reference?

All 16 runs passed the [predeclared numerical checks](AFTER_RAIN.md). There were zero positivity clips. The largest absolute departure in deep water beside buildings was 10.51 m³ in a first-hour minute (extreme, Starter). This is a check of the implementation. It supplies no confidence interval for the two hours after rain.

The step count and maximum CFL cover the entire run. The remaining columns cover only the rainfall period. Map error is the summed absolute peak-depth difference divided by summed Float64 depth over the union of cells deeper than 5 cm. Street compares the primary depth peaks. Water and Exposure give the largest absolute minute error in each volume divided by the corresponding reference maximum. Cutoff compares total surface water at the last minute of rain. The final column shows the numerator of the exposure error.

| Design | Layout | Steps | CFL | Map | Street | Water | Cutoff | Exposure | Gap, m³ |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Limited | Baseline | 56,442 | 1.000000 | 0.0028% | 0.0019% | 0.0007% | 0.0006% | 0.0031% | 0.56 |
| Limited | Starter | 56,440 | 1.000000 | 0.0029% | 0.0018% | 0.0007% | 0.0007% | 0.0247% | 4.41 |
| Limited | Surface | 56,429 | 1.000000 | 0.0029% | 0.0019% | 0.0007% | 0.0007% | 0.0035% | 0.63 |
| Limited | Sewer | 56,430 | 1.000000 | 0.0030% | 0.0007% | 0.0008% | 0.0004% | 0.0041% | 0.74 |
| Moderate | Baseline | 60,969 | 1.000000 | 0.0024% | 0.0015% | 0.0018% | 0.0017% | 0.0201% | 5.28 |
| Moderate | Starter | 60,967 | 1.000000 | 0.0024% | 0.0017% | 0.0018% | 0.0017% | 0.0384% | 9.95 |
| Moderate | Surface | 60,962 | 1.000000 | 0.0023% | 0.0016% | 0.0017% | 0.0016% | 0.0386% | 9.92 |
| Moderate | Sewer | 60,957 | 1.000000 | 0.0021% | 0.0003% | 0.0014% | 0.0013% | 0.0205% | 5.29 |
| Extreme | Baseline | 76,343 | 1.000000 | 0.0023% | 0.0003% | 0.0016% | 0.0016% | 0.0127% | 10.30 |
| Extreme | Starter | 76,341 | 1.000000 | 0.0023% | 0.0002% | 0.0016% | 0.0016% | 0.0130% | 10.51 |
| Extreme | Surface | 76,334 | 1.000000 | 0.0023% | 0.0003% | 0.0016% | 0.0016% | 0.0128% | 10.32 |
| Extreme | Sewer | 76,331 | 1.000000 | 0.0024% | 0.0003% | 0.0016% | 0.0016% | 0.0129% | 10.31 |
| Ida-like | Baseline | 72,248 | 1.000000 | 0.0020% | 0.0005% | 0.0013% | 0.0012% | 0.0087% | 5.26 |
| Ida-like | Starter | 72,248 | 1.000000 | 0.0020% | 0.0002% | 0.0013% | 0.0012% | 0.0087% | 5.26 |
| Ida-like | Surface | 72,246 | 1.000000 | 0.0020% | 0.0000% | 0.0013% | 0.0012% | 0.0088% | 5.26 |
| Ida-like | Sewer | 72,241 | 1.000000 | 0.0020% | 0.0001% | 0.0013% | 0.0011% | 0.0087% | 5.23 |

The follow-up has no independent Float64 replay or field measurements. It assumes no further rain, the same inlet capacity and no sewer surcharge returning to the street. Residual pools at minute 180 do not establish a final drainage time. The results cannot extend the observed events, estimate a return period or show that a route is safe.

[Minute records and source fingerprints](../results/recession.json) · [Reproduce the experiment](AFTER_RAIN.md#reproduction) · [Verification code](../tests/recession.test.ts) · [Independent reader](../data-pipeline/check_after_rain.py) · [Limitations](LIMITATIONS.md)
