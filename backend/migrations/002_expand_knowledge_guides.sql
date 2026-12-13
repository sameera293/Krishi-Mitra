-- Expand the three built-in guides without deleting or duplicating records.
-- Frontend translations mirror this version so that the same articles are
-- readable in every supported language and can be cached for offline reading.
UPDATE farming_guides
SET content = $$
## Introduction
A soil test is a planned check of the soil in a particular field. It helps show which nutrients and soil conditions may limit a crop, so fertilizer and soil amendments can be chosen from evidence instead of guesswork. A soil test is one input to farm decisions; it does not replace advice about the crop, season, water supply, or local conditions.

## Why it is important
Two fields on the same farm can differ because of soil type, slope, past crops, irrigation, manure use, or erosion. A single sample from one corner may not represent both. Testing can help identify nutrient shortages, excesses, or an unsuitable soil reaction before inputs are purchased. The Government of India Soil Health Card scheme reports soil status and crop-based fertilizer and amendment advice; ICAR also emphasizes matching nutrient decisions to soil status, crop needs, irrigation, and season.

## Practical steps
1. **Choose the area to test.** Treat visibly different fields or patches separately. Note the field boundary, recent crop, irrigation source, manure and fertilizer history, and any unusual problem.
2. **Ask the laboratory how to sample.** Contact a recognized soil testing laboratory, Agriculture Department office, KVK, or agricultural university for its current sampling instructions. The correct depth, number of subsamples, timing, and container can vary with the crop and purpose of testing.
3. **Collect a representative sample.** Follow the laboratory’s pattern for taking several small portions from the field area. Avoid unusual spots such as field edges, compost heaps, fertilizer bands, waterlogged depressions, roadsides, and places where material was recently spilled unless that patch is being investigated separately. Use clean tools and do not mix soil from unlike areas.
4. **Label and submit it clearly.** Identify the field and farmer, state the crop planned or growing, and provide the requested history. Keep a copy of the submission details and the report.
5. **Read the report with the right crop in mind.** Check the sample date, units, nutrient status, pH and any other reported factors. Ask the laboratory or an extension worker to explain unfamiliar terms. Use the recommendation for the named crop and season; do not transfer fertilizer amounts from another crop or field.
6. **Keep records.** Save each report with the field name, date, crop, and inputs actually applied. Compare later reports and crop observations. Retest on the schedule advised by the soil testing programme or local expert rather than assuming one result remains current indefinitely.

## Example
A farmer in Telangana may have a deeper black-soil plot and a lighter patch that drains faster, even within one village. If the farmer plans the same crop on both, the extension office may advise separate samples. The reports can then guide field-specific decisions. This is an illustration of sampling logic, not a fertilizer prescription for Telangana soils.

## Common mistakes
- Combining soil from different fields or clearly different soil patches into one sample.
- Taking soil only beside the bund, water channel, manure heap, or recently fertilized row.
- Sending an unlabeled sample or omitting the crop and field history requested by the laboratory.
- Treating a phone reading, old report, or one N-P-K value as a complete soil diagnosis.
- Applying a neighbor’s fertilizer schedule without checking crop, soil report, yield goal, and local advice.

## Precautions
Sampling instructions are not identical for every test. Follow the selected laboratory’s current directions, especially for depth, number of portions, timing, and handling. If a crop is failing in only one small area, describe that problem and ask whether it needs a separate diagnostic sample. Do not infer micronutrient needs or fertilizer quantities from a basic N-P-K reading alone. Seek help from a soil testing laboratory, KVK, PJTSAU or another agricultural university, or the district agriculture office when results are unclear.

## Key takeaways
- Sample each reasonably uniform field area as the laboratory instructs.
- Use a recognized laboratory and keep the field and crop details with the report.
- Follow crop-specific recommendations and local expert advice; do not copy rates from another farm.

## References
- Soil Health Card Scheme: Frequently Asked Questions, Department of Agriculture & Farmers Welfare — https://soilhealth.dac.gov.in/files/FAQ_Final_English.pdf
- Soil Intelligence: Precision Nutrient Management for Sustainable Agriculture, ICAR — https://www.icar.org.in/en/node/25725
$$
WHERE language='en' AND lower(title)=lower('Start with a soil test');

UPDATE farming_guides
SET content = $$
## Introduction
Irrigation should supply water when and where a crop needs it while avoiding avoidable losses. The right timing and amount depend on the crop, its growth stage, root zone, soil, recent rain, weather, and the irrigation method. There is no single calendar that fits every farm. Soil-moisture observation and local crop advice are safer guides than copying a fixed schedule.

## Why it is important
Both shortage and excess water can harm crops. Too little water at a sensitive growth stage can stress plants; too much can leave roots short of air, move nutrients below the root zone, encourage some diseases, or waste pumping and water resources. ICAR research on irrigation scheduling has used crop water demand and soil moisture deficit together, showing why decisions need to reflect field conditions. Telangana farmers also work across different soils, rainfall patterns, water sources, and crops, so advice for one district or crop should not automatically be applied elsewhere.

## Practical steps
1. **Know the crop and stage.** Use a locally recommended crop calendar or advisory to identify stages when water stress is especially harmful. Do not assume every crop needs the same interval or that a rain-fed field needs irrigation after every dry-looking day.
2. **Check the root-zone soil.** Look at soil moisture in more than one representative part of the field and at a depth relevant to the crop roots. A surface crust can look dry while deeper soil is moist; a wet surface can hide a dry root zone. If available, learn to use a suitable sensor or tensiometer with local technical support.
3. **Check rain and weather.** Consider recent rainfall, the forecast, heat, wind, and the field’s drainage before starting irrigation. A forecast is uncertain, so inspect the field again when conditions change. Record when water was applied and what happened afterward.
4. **Match the method to the crop and field.** Maintain channels, gates, pipes, or drip lines so water reaches the intended area. Repair leaks and uneven outlets. Where a crop and field design are suitable, ask local experts whether drip, sprinkler, furrow, or another method is practical and affordable. A method that works for vegetables may not suit a paddy crop or every soil.
5. **Avoid runoff and prolonged ponding where not required.** Apply water in a way the soil can absorb and the crop can use. Do not assume standing water is beneficial for every crop. Some rice systems use managed water as part of their agronomy; other crops can be damaged by waterlogging. Follow crop-specific guidance.
6. **Review the result.** After irrigation, check whether moisture reached the active root zone, whether water ran off or pooled, and whether plants recovered. Use these observations to improve the next decision, not as a universal timing rule for other fields.

## Example
After a Telangana monsoon shower, a farmer may postpone irrigation in a field where the root zone is still moist, then recheck after warmer or windy days. A nearby lighter-soil field may lose moisture sooner. The observation should be made in each field and interpreted using the crop stage and local advisory; the example does not prescribe an interval.

## Common mistakes
- Irrigating only by the calendar without checking soil, rain, crop stage, or water availability.
- Judging the whole root zone from the top few millimetres of soil.
- Leaving leaks, blocked outlets, or uneven channels uncorrected.
- Applying a rice water practice to a crop that is sensitive to waterlogging.
- Assuming a sensor reading or forecast is meaningful without suitable placement, calibration, and local interpretation.

## Precautions
Do not reduce or increase irrigation sharply based only on a general guide. Water needs differ with crop variety, soil texture and depth, rooting, stage, temperature, and rainfall. Protect wells, tanks, and shared water sources; follow local water-sharing rules. If salinity, poor drainage, wilting, or water shortage is present, ask the KVK, irrigation department, PJTSAU or another agricultural university, or district agriculture office for crop- and location-specific guidance.

## Key takeaways
- Check root-zone moisture, crop stage, recent rain, and forecast before irrigating.
- Repair distribution problems and avoid runoff or unwanted ponding.
- Use local crop guidance; this article does not set a universal schedule or volume.

## References
- Kumar et al., Development of decision support system based on crop water demand and soil moisture deficit for real-time irrigation scheduling, ICAR-Indian Agricultural Research Institute — https://epubs.icar.org.in/index.php/IJAgS/article/view/70184
- Water-smart management practices, Indian Farming / ICAR-IARI — https://icar.org.in/sites/default/files/2025-11/December_2025%20Indian%20Farming.pdf
$$
WHERE language='en' AND lower(title)=lower('Use water carefully');

UPDATE farming_guides
SET content = $$
## Introduction
Integrated pest management (IPM) is a way to prevent and manage crop pests by combining suitable methods and using pesticides only when justified. It starts with observing the crop and identifying the problem. A damaged leaf does not by itself prove which pest or disease is responsible, and not every insect found in a field is harmful.

## Why it is important
Early identification can prevent unnecessary treatments and help farmers choose a response suited to the crop and pest. IPM can combine crop and field management, resistant varieties where locally recommended, physical or mechanical measures, biological control, monitoring, and carefully selected chemical control. ICAR describes these methods as dependent on crop, pest, and field conditions. Preserving useful predators and parasitoids can also support natural pest regulation.

## Practical steps
1. **Scout systematically.** Walk the field regularly using a repeatable route and inspect representative plants from different areas, not just the most damaged edge. Record the date, crop stage, affected part, number or pattern of affected plants, and whether damage is increasing.
2. **Identify before acting.** Note the insect, eggs, larvae, disease signs, weeds, or other cause where possible. Photograph the plant and pest, including both sides of leaves and the whole plant. Ask a KVK, agriculture officer, university specialist, or trained plant-protection worker when identification is uncertain.
3. **Distinguish pests from beneficial organisms.** Predators, parasitoids, and pollinators may be present. Avoid broad treatment simply because insects are visible. Follow crop- and pest-specific local thresholds or advisories when available; thresholds differ and should not be guessed from a general article.
4. **Use prevention and non-chemical options where appropriate.** Follow locally recommended sowing dates, healthy seed, sanitation, rotation, resistant varieties, crop residues management, traps, or physical removal only when they fit that crop and pest. Keep the field observation record so recurring issues can be discussed with an expert.
5. **Choose a response from a current advisory.** If treatment is needed, confirm that the product is registered and labeled for the crop and target pest. Read and follow the current label and leaflet for dose, protective equipment, application, re-entry, harvest interval, storage, and disposal. Do not mix products or change the dose unless the label and qualified local advice explicitly support it.
6. **Review after action.** Recheck the field at the interval advised by the local expert or product label. Record what was used and whether the problem changed. Repeated failure may mean the pest was misidentified, the timing was wrong, or resistance or another cause needs expert assessment.

## Example
A farmer sees holes in maize leaves. Rather than spraying immediately, the farmer checks several rows for fresh damage, looks for the pest and its life stage, and shares clear photos with the local KVK. The response then follows the current maize advisory for that pest and location. This example does not prescribe a treatment or pesticide.

## Common mistakes
- Treating every insect as a pest or applying a pesticide from a symptom alone.
- Using a neighbor’s chemical, dose, or spray interval without checking the crop and target pest label.
- Repeating the same pesticide without review or advice.
- Ignoring beneficial insects, protective clothing, wind direction, water sources, or the pre-harvest interval.
- Keeping pesticides in drink bottles or disposing of containers in fields, drains, or ponds.

## Precautions
Use only products legally registered and labeled for the crop and pest, and follow all label instructions. Wear the specified protective equipment; keep people and animals away as directed; protect water, food, and feed; observe re-entry and pre-harvest intervals; and store and dispose of products and containers safely. Do not make pesticide recommendations from this general guide. For a suspected outbreak, uncertain identification, or lack of control, contact a KVK or district plant-protection/agriculture office promptly.

## Key takeaways
- Observe and identify before deciding; beneficial insects may also be present.
- Prefer an integrated, locally advised response and use chemicals only when appropriate.
- Follow the current registered product label and seek expert help when uncertain.

## References
- Integrated Pest Management: A Sustainable Approach to Responsible Pest Management, ICAR — https://www.icar.org.in/en/integrated-pest-management-sustainable-approach-responsible-pest-management
- Primary Package Label, Directorate of Plant Protection, Quarantine & Storage (example of crop-specific label directions) — https://ppqs.gov.in/sites/default/files/indoxacarb_14.5_sc_1.pdf
$$
WHERE language='en' AND lower(title)=lower('Integrated pest management');
