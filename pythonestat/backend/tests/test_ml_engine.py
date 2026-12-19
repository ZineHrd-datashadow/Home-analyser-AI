import pandas as pd
from app import ml_engine as ml


def sample_records(n=60):
    frame = pd.DataFrame({
        "OverallQual": [5 + (i % 5) for i in range(n)],
        "GrLivArea": [900 + i * 12 for i in range(n)],
        "TotalBsmtSF": [500 + i * 5 for i in range(n)],
        "1stFlrSF": [600 + i * 4 for i in range(n)],
        "2ndFlrSF": [100 + i * 2 for i in range(n)],
        "YearBuilt": [1950 + i % 60 for i in range(n)],
        "YearRemodAdd": [1960 + i % 55 for i in range(n)],
        "YrSold": [2006 + i % 5 for i in range(n)],
        "Neighborhood": ["NAmes" if i % 2 else "CollgCr" for i in range(n)],
        "SalePrice": [90000 + i * 2200 for i in range(n)],
    })
    return [{"id": i + 1, "row": row.drop(labels=["SalePrice"]).to_dict(), "price": float(row.SalePrice)} for i, row in frame.iterrows()]


def test_original_model_ids_are_available():
    assert [x["id"] for x in ml.PRESETS] == ["mean", "linear", "ridge", "lasso", "elasticnet", "tree", "rf", "et", "gb", "hgb", "blend", "stack"]


def test_train_predict_roundtrip():
    rows = sample_records()
    artifact = ml.train(rows, "ridge", {}, folds=3)
    result = ml.predict_artifact(artifact, rows[0]["row"])
    assert result["price"] > 0
    assert result["high"] >= result["low"]
    assert artifact["metrics"]["rmsle"] >= 0
    # The valuation form sends a partial feature vector; defaults fill the rest.
    partial = {"OverallQual": 7, "GrLivArea": 1700, "Neighborhood": "NAmes"}
    assert ml.predict_artifact(artifact, partial)["price"] > 0


def test_stack_ensemble_predicts():
    rows = sample_records()
    artifact = ml.train_ensemble(rows, "stack", ["ridge", "tree"], folds=3)
    assert ml.predict_artifact(artifact, rows[0]["row"])["price"] > 0


def test_anomaly_response_contract():
    result = ml.detect_anomalies(sample_records(), limit=5)
    assert "anomalies" in result and "summary" in result
