# Model evaluation — benchmark run

## Dataset

Training used `ml/dataset/Crop_recommendation.csv`, the Kaggle Crop Recommendation Dataset attributed to Atharva Ingle ([Kaggle dataset page](https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset)). The current audit found 2,200 rows, seven numeric features (`N`, `P`, `K`, `temperature`, `humidity`, `ph`, `rainfall`), one label, 22 balanced crop classes (100 rows each), no missing values, and no exact duplicate rows. The exact file SHA-256 and feature summary are recorded in `ml/models/evaluation.json`.

The dataset listing reports Apache 2.0, but its data provenance and label-generation process are not adequately documented. Its class labels indicate benchmark classes; they are not observed yields, profitability, or validated crop suitability. N/P/K measurement units and rainfall aggregation period are also unspecified. Treat this run as a pipeline benchmark only.

## Evaluation protocol

- Duplicate and missing rows are counted and removed; feature values are checked against the prediction service's documented bounds.
- One stratified 80/20 split uses random seed 42.
- Model selection uses five-fold stratified cross-validation on the training partition only, scored by weighted F1.
- The held-out 20% partition is not used to choose the winning model. Each candidate is then fitted on the 80% training partition and reported once against the held-out test data.
- Compared models: Random Forest (300 trees), Decision Tree, and HistGradientBoosting.
- Metrics include accuracy, weighted precision/recall/F1, per-class precision/recall/F1/support, and confusion matrix.

## Results

Selected model: **Random Forest**, chosen by mean training-only cross-validation weighted F1 (0.993714).

| Model | CV weighted F1 mean | Held-out accuracy | Held-out weighted precision | Held-out weighted recall | Held-out weighted F1 |
|---|---:|---:|---:|---:|---:|
| Random Forest | 0.993714 | 0.993182 | 0.993506 | 0.993182 | 0.993178 |
| Decision Tree | 0.985209 | 0.979545 | 0.980598 | 0.979545 | 0.979423 |
| HistGradientBoosting | 0.992624 | 0.988636 | 0.989571 | 0.988636 | 0.988612 |

These are scores on a random held-out split of this benchmark only. They do **not** establish performance on Indian districts, seasons, farms, soil labs, yield, or farmer outcomes. Do not present the score as a calibrated probability of success. Regional, temporal, and field validation is required before real-world use.

## Generated artifacts

- `ml/models/crop_model.joblib` — selected fitted Random Forest.
- `ml/models/evaluation.json` — dataset hash, cleaning audit, cross-validation and test metrics, class report, confusion-matrix values, and feature summary.
- `ml/models/confusion_matrix.png` — selected model's held-out confusion matrix.
- `ml/models/data_overview.png` — feature distributions and class counts.

To reproduce from the `ml` directory:

```powershell
python -m src.train --dataset dataset/Crop_recommendation.csv --output-dir models
python -m unittest discover -s tests -v
```
