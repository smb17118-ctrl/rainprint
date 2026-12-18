# References

Accessed December 18, 2026. Dataset identifiers, download paths and licensing are recorded separately in [Data sources](DATA_SOURCES.md).

## Numerical method

- G. Chen and S. Noelle (2017). [A New Hydrostatic Reconstruction Scheme Based on Subcell Reconstructions](https://doi.org/10.1137/15M1053074), SIAM Journal on Numerical Analysis 55, 758–784. [Author copy](https://archive.ymsc.tsinghua.edu.cn/pacm_download/601/11911-SINUM-2017-Chen.pdf). Basis of the production face correction.
- E. Audusse et al. (2004). [A Fast and Stable Well-Balanced Scheme with Hydrostatic Reconstruction for Shallow Water Flows](https://doi.org/10.1137/S1064827503431090). Comparison method in the design prototype.
- P. Bates, M. Horritt and T. Fewtrell (2010). [A simple inertial formulation of the shallow water equations for efficient two dimensional flood inundation modelling](https://doi.org/10.1016/j.jhydrol.2010.03.027). Background on reduced momentum equations.
- G. de Almeida et al. (2012). [Improving the stability of a simple formulation of the shallow water equations for 2-D flood modeling](https://doi.org/10.1029/2011WR011570). Local-inertial comparator.
- [Rainprint design prototype](../reference/rainprint_ref.c). Anthropic Claude, December 17–18, 2026, provided with the project specification. Benchmark geometry, parameter defaults and comparison implementations.

## Drainage, observations and terrain

- Environment Agency (2021). [Improving surface water flood mapping by estimating local drainage rates](https://assets.publishing.service.gov.uk/media/603660e18fa8f5480ff52477/Improving_surface_water_flood_mapping_-_estimating_local_drainage_rates_-_report.pdf#page=4). The 12 mm/h national default motivates one sensitivity case. English catchments cannot establish local sewer capacity in Queens.
- Federal Highway Administration (2024). [HEC-22 Urban Drainage Design, fourth edition](https://highways.dot.gov/media/211721#page=138), eqs. 7.14–7.15, table 7.5, example 7.5. [State-hosted copy](https://transportation.ky.gov/Highway-Design/Drainage%20Manual/HEC-22%282024-02%29.pdf#page=138). We use the curb-side grate illustration as a nominal size.
- US EPA (2022). [Storm Water Management Model User’s Manual Version 5.2](https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P10145M6.TXT), appendix A. Manning roughness, depression storage and conductivity inform the [material assumptions](../src/model/parameters.json).
- Mydlarz et al. (2024). [FloodNet ultrasonic street sensors](https://doi.org/10.1029/2023WR036806). [Network methods](https://www.floodnet.nyc/methodology) and [Open Data description](https://data.cityofnewyork.us/api/views/aq7i-eu5q/files/babcd697-b065-4ef2-8990-fae85df3809f?download=true&filename=Floodnet_Open_Data_-_Data_Description_03.05.2026.pdf). Event quality control, timestamps, offsets, threshold durations and attribution.
- NWS New York. [May 20, 2026 flash flooding](https://www.weather.gov/okx/20260520). Documents strong local differences. The radar estimate at the site and the airport gauge in the model cover the same event window. Neither is the maximum hourly rain rate over the borough.
- NYC DEP. [2024 Stormwater Analysis](https://www.nyc.gov/assets/dep/downloads/pdf/water/stormwater/2024-stormwater-analysis-report.pdf) and [stormwater map service](https://services2.arcgis.com/IsDCghZ73NgoYoz5/ArcGIS/rest/services/Moderate_Current_Sea_Levels/FeatureServer). [NYC Emergency Management hazard report](https://www.nyc.gov/assets/em/downloads/pdf/hazard_mitigation/2024-RL_Full-Report_Digital_pages.pdf#page=89). Rainfall and mapping assumptions. See [local context](CONTEXT.md) for sources on Ida, sewer investment and the South Jamaica Houses project.

- Defra and Environment Agency (2006). [Flood Risks to People, Phase 2, FD2321/TR2](https://assets.publishing.service.gov.uk/media/602bbc3de90e07055f646148/Flood_risks_to_people_-_Phase_2_Guidance_Document_Technical_report.pdf#page=74). Section 7 and tables 7.1–7.2 define the hazard rating, debris adjustment and class boundaries.

## Source tracing and exposure

- K. Vercruysse et al. (2019). [Developing spatial prioritization criteria for integrated urban flood management based on a source-to-impact flood analysis](https://doi.org/10.1016/j.jhydrol.2019.124038). Spatial rainfall-cell dependencies and CityCAT simulations in Newcastle upon Tyne.
- C. Iliadis, V. Glenis and C. Kilsby (2024). [A cost-benefit ‘source-receptor’ framework for implementation of Blue-Green flood risk management](https://doi.org/10.1016/j.jhydrol.2024.131113). The maximum-capture experiments omit rainfall in individual source areas.
- M. D. Wilson and T. J. Coulthard (2023). [Tracing and visualisation of contributing water sources in the LISFLOOD-FP model of flood inundation](https://gmd.copernicus.org/articles/16/2415/2023/). Established precedent for passive source tracking within a flood simulation.
- J. Rentschler, M. Salhab and B. A. Jafino (2022). [Flood exposure and poverty in 188 countries](https://doi.org/10.1038/s41467-022-30727-4). [Open paper, abstract](https://pure.tudelft.nl/ws/portalfiles/portal/125578169/s41467_022_30727_4.pdf#page=1). Their estimate of 1.81 billion people exposed to a 1-in-100-year flood includes several flood mechanisms. It is not a global count of basement floods or cloudburst deaths.

## Planning data and sizing

- Huizinga, J., de Moel, H. & Szewczyk, W. (2017). [Global flood depth-damage functions. Methodology and the database with guidelines](https://publications.jrc.ec.europa.eu/repository/handle/JRC105688), EUR 28552 EN, JRC105688. See [the paired damage calculation](ECONOMICS.md).
- NYC DEP. [Stormwater Manual](https://www.bers.nyc.gov/assets/dep/downloads/pdf/water/stormwater/unified-stormwater-rule/uswr_nyc_stormwater_manual.pdf), [Green Infrastructure On-site Design Manual](https://www.bers.nyc.gov/assets/dep/downloads/pdf/water/stormwater/green-infrastructure/nyc-green-infrastructure-onsite-design-manual-v2.pdf), and [detention examples](https://www.nyc.gov/assets/dep/downloads/pdf/water/stormwater/unified-stormwater-rule/uswr_nyc_stormwater_manual_appendix-g-b_detention-series-examples.pdf). Source documents and the price comparisons in the [cost register](COSTS.md) checked 2026-12-18.
- US EPA. [Urban Storm Water Best Management Practices, Preliminary Data Summary](https://www.epa.gov/sites/default/files/2015-11/documents/urban-stormwater-bmps_preliminary-study_1999.pdf), chapter 6. [Newark green streets](https://www.epa.gov/sites/default/files/2018-12/documents/newark-greenstreet-final-report_3-20-15-v7rv1.pdf), Table 4. The former predates current labor and maintenance conditions and only informs the range.
