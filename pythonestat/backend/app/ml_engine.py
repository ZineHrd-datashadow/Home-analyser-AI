"""Python implementation of ESTATIQ AI's housing ML workflow.

The browser-facing contract is kept compatible with the former /api/ml endpoints.
Models are trained with scikit-learn and serialized as joblib bytes for persistence.
"""
from __future__ import annotations
import base64, io, math, time
import numpy as np
import pandas as pd
import joblib
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OneHotEncoder, StandardScaler, FunctionTransformer
from sklearn.linear_model import LinearRegression, Ridge, Lasso, ElasticNet
from sklearn.tree import DecisionTreeRegressor
from sklearn.ensemble import RandomForestRegressor, ExtraTreesRegressor, GradientBoostingRegressor, HistGradientBoostingRegressor, VotingRegressor, StackingRegressor
from sklearn.model_selection import KFold, cross_val_predict
from sklearn.metrics import mean_squared_log_error, mean_absolute_error, mean_squared_error, r2_score
from sklearn.inspection import permutation_importance
from sklearn.neighbors import NearestNeighbors, LocalOutlierFactor
from sklearn.ensemble import IsolationForest
from sklearn.base import clone, BaseEstimator, TransformerMixin

PRESETS = [
 {"id":"mean","label":"Mean baseline","family":"baseline","description":"Predicts the training mean of log1p(SalePrice).","defaults":{},"cost":1},
 {"id":"linear","label":"Linear Regression","family":"linear","description":"Ordinary least squares with a lightly regularised normal equation.","defaults":{"alpha":1e-6},"searchSpace":{"alpha":{"type":"float","low":1e-8,"high":1e-2,"log":True}},"cost":2},
 {"id":"ridge","label":"Ridge","family":"linear","description":"L2 regularised linear model — stable with correlated Ames features.","defaults":{"alpha":12},"searchSpace":{"alpha":{"type":"float","low":.01,"high":500,"log":True}},"cost":2},
 {"id":"lasso","label":"Lasso","family":"linear","description":"L1 coordinate descent producing sparse, interpretable coefficients.","defaults":{"alpha":.0006,"maxIter":150},"searchSpace":{"alpha":{"type":"float","low":1e-5,"high":.005,"log":True}},"cost":3},
 {"id":"elasticnet","label":"ElasticNet","family":"linear","description":"Mixed L1/L2 penalty balancing sparsity and stability.","defaults":{"alpha":.0006,"l1Ratio":.5,"maxIter":150},"searchSpace":{"alpha":{"type":"float","low":1e-5,"high":.005,"log":True},"l1Ratio":{"type":"float","low":.05,"high":.95}},"cost":3},
 {"id":"tree","label":"Decision Tree","family":"tree","description":"Single histogram-binned CART regressor — fully inspectable rules.","defaults":{"maxDepth":7,"minSamplesLeaf":5},"searchSpace":{"maxDepth":{"type":"int","low":3,"high":14},"minSamplesLeaf":{"type":"int","low":1,"high":20}},"cost":2},
 {"id":"rf","label":"Random Forest","family":"ensemble","description":"Bagged depth-limited trees with feature subsampling.","defaults":{"nTrees":60,"maxDepth":12,"minSamplesLeaf":2,"featureRatio":.35,"subsample":1},"searchSpace":{"nTrees":{"type":"int","low":20,"high":150},"maxDepth":{"type":"int","low":5,"high":20},"minSamplesLeaf":{"type":"int","low":1,"high":8},"featureRatio":{"type":"float","low":.15,"high":.9}},"cost":6},
 {"id":"et","label":"Extra Trees","family":"ensemble","description":"Extremely randomised trees — random thresholds reduce variance further.","defaults":{"nTrees":60,"maxDepth":14,"minSamplesLeaf":2,"featureRatio":.5,"subsample":1,"randomSplits":True},"searchSpace":{"nTrees":{"type":"int","low":20,"high":150},"maxDepth":{"type":"int","low":6,"high":22},"featureRatio":{"type":"float","low":.2,"high":1}},"cost":6},
 {"id":"gb","label":"Gradient Boosting","family":"boosting","description":"Residual boosted shallow trees with shrinkage.","defaults":{"nTrees":220,"learningRate":.06,"maxDepth":3,"minSamplesLeaf":5,"featureRatio":.8,"subsample":1},"searchSpace":{"nTrees":{"type":"int","low":80,"high":500},"learningRate":{"type":"float","low":.01,"high":.2,"log":True},"maxDepth":{"type":"int","low":2,"high":6},"minSamplesLeaf":{"type":"int","low":1,"high":20},"featureRatio":{"type":"float","low":.4,"high":1},"subsample":{"type":"float","low":.6,"high":1}},"cost":7},
 {"id":"hgb","label":"HistGradientBoosting","family":"boosting","description":"Histogram booster using binned feature splits.","defaults":{"nTrees":300,"learningRate":.07,"maxDepth":4,"minSamplesLeaf":8,"featureRatio":.7,"subsample":.85},"searchSpace":{"nTrees":{"type":"int","low":100,"high":600},"learningRate":{"type":"float","low":.01,"high":.25,"log":True},"maxDepth":{"type":"int","low":2,"high":8},"minSamplesLeaf":{"type":"int","low":2,"high":40},"subsample":{"type":"float","low":.5,"high":1}},"cost":8},
 {"id":"blend","label":"Weighted Blend","family":"ensemble","description":"Inverse-MSE weighted blend of the best independently trained models.","defaults":{"members":3},"cost":12},
 {"id":"stack","label":"Stacked Generalisation","family":"ensemble","description":"Ridge meta-learner fitted on out-of-fold base predictions.","defaults":{"members":3,"alpha":1},"cost":12},
]
ENGINEERED = [
 {"key":"TotalSF","label":"TotalSF","group":"DIMENSIONS","formula":"TotalBsmtSF + 1stFlrSF + 2ndFlrSF","rationale":"Total usable floor area across basement and both above-grade floors.","enabledByDefault":True},
 {"key":"TotalBathrooms","label":"TotalBathrooms","group":"ROOMS","formula":"FullBath + 0.5*HalfBath + BsmtFullBath + 0.5*BsmtHalfBath","rationale":"Single comparable bathroom count including basement facilities.","enabledByDefault":True},
 {"key":"HouseAgeAtSale","label":"HouseAgeAtSale","group":"CONSTRUCTION","formula":"YrSold - YearBuilt","rationale":"Age of the building at the moment of the transaction.","enabledByDefault":True},
 {"key":"YearsSinceRemodel","label":"YearsSinceRemodel","group":"CONSTRUCTION","formula":"YrSold - YearRemodAdd","rationale":"Elapsed time since the last remodel.","enabledByDefault":True},
 {"key":"TotalPorchSF","label":"TotalPorchSF","group":"OUTDOOR","formula":"WoodDeckSF + OpenPorchSF + EnclosedPorch + 3SsnPorch + ScreenPorch","rationale":"Aggregate outdoor living surface.","enabledByDefault":True},
 {"key":"TotalQualityScore","label":"TotalQualityScore","group":"CONSTRUCTION","formula":"2*OverallQual + ord(ExterQual) + ord(KitchenQual) + ord(BsmtQual) + ord(GarageFinish) + ord(HeatingQC)","rationale":"Composite finish-quality index built from documented ordinal scales.","enabledByDefault":True},
 {"key":"TotalGarageCapacity","label":"TotalGarageCapacity","group":"GARAGE","formula":"GarageCars * GarageArea","rationale":"Interaction term capturing both bay count and physical garage size.","enabledByDefault":True},
 {"key":"LivAreaPerRoom","label":"LivAreaPerRoom","group":"DIMENSIONS","formula":"GrLivArea / max(TotRmsAbvGrd, 1)","rationale":"Average room size.","enabledByDefault":False},
 {"key":"HasPool","label":"HasPool","group":"OUTDOOR","formula":"PoolArea > 0 ? 1 : 0","rationale":"Binary pool indicator.","enabledByDefault":False},
 {"key":"Remodeled","label":"Remodeled","group":"CONSTRUCTION","formula":"YearRemodAdd != YearBuilt ? 1 : 0","rationale":"Flags properties remodelled after construction.","enabledByDefault":False},
]
ORDINAL_SCALES={
 "ExterQual":["NA","Po","Fa","TA","Gd","Ex"],"ExterCond":["NA","Po","Fa","TA","Gd","Ex"],"KitchenQual":["NA","Po","Fa","TA","Gd","Ex"],"BsmtQual":["NA","Po","Fa","TA","Gd","Ex"],"BsmtCond":["NA","Po","Fa","TA","Gd","Ex"],"HeatingQC":["NA","Po","Fa","TA","Gd","Ex"],"FireplaceQu":["NA","Po","Fa","TA","Gd","Ex"],"GarageQual":["NA","Po","Fa","TA","Gd","Ex"],"GarageCond":["NA","Po","Fa","TA","Gd","Ex"],"PoolQC":["NA","Po","Fa","TA","Gd","Ex"],"BsmtExposure":["NA","No","Mn","Av","Gd"],"BsmtFinType1":["NA","Unf","LwQ","Rec","BLQ","ALQ","GLQ"],"BsmtFinType2":["NA","Unf","LwQ","Rec","BLQ","ALQ","GLQ"],"Functional":["Sal","Sev","Maj2","Maj1","Mod","Min2","Min1","Typ"],"Fence":["NA","MnWw","GdWo","MnPrv","GdPrv"],"GarageFinish":["NA","Unf","RFn","Fin"],"LotShape":["IR3","IR2","IR1","Reg"],"LandSlope":["Sev","Mod","Gtl"],"PavedDrive":["N","P","Y"],"Street":["Grvl","Pave"],"CentralAir":["N","Y"],"LandContour":["Low","HLS","Bnk","Lvl"],"Utilities":["NoSeWa","AllPub"]
}
ORDINAL_ABSENCE_VALID={"BsmtQual","BsmtCond","BsmtExposure","BsmtFinType1","BsmtFinType2","GarageFinish","GarageQual","GarageCond","PoolQC","FireplaceQu","Fence"}
NOMINAL_COLUMNS={"MSSubClass","MSZoning","Neighborhood","BldgType","HouseStyle","RoofStyle","Exterior1st","Exterior2nd","MasVnrType","Foundation","Heating","Electrical","GarageType","GarageCond","SaleType","SaleCondition","LotConfig","Condition1","Condition2","Alley","MiscFeature"}

NUMERIC_HINTS = {"LotArea","LotFrontage","GrLivArea","TotalBsmtSF","GarageArea","OverallQual","YearBuilt","1stFlrSF","2ndFlrSF","WoodDeckSF","OpenPorchSF","PoolArea","MiscVal","BedroomAbvGr","TotRmsAbvGrd","FullBath","HalfBath","BsmtFullBath","BsmtHalfBath","YrSold","YearRemodAdd","GarageCars","Fireplaces","KitchenAbvGr","OverallCond","MoSold","3SsnPorch","EnclosedPorch","ScreenPorch","LowQualFinSF","BsmtFinSF1","BsmtFinSF2","BsmtUnfSF","MasVnrArea","OpenPorchSF","LotFrontage"}
CORE_FEATURES = {"MSSubClass","MSZoning","Neighborhood","BldgType","HouseStyle","OverallQual","OverallCond","LotArea","LotFrontage","GrLivArea","TotalBsmtSF","1stFlrSF","2ndFlrSF","BedroomAbvGr","FullBath","HalfBath","KitchenAbvGr","TotRmsAbvGrd","Fireplaces","KitchenQual","YearBuilt","YearRemodAdd","ExterQual","ExterCond","RoofStyle","Exterior1st","GarageCars","GarageArea","GarageYrBlt","GarageType","GarageFinish","WoodDeckSF","OpenPorchSF","EnclosedPorch","PoolArea","Fence"}


def _records_df(records):
    rows=[]
    for r in records:
        if isinstance(r,dict) and "row" in r:
            row=dict(r.get("row") or {}); row["__record_id"]=r.get("id"); row["SalePrice"]=r.get("price", row.get("SalePrice"))
        else: row=dict(r)
        rows.append(row)
    df=pd.DataFrame(rows)
    if "SalePrice" in df: df["SalePrice"]=pd.to_numeric(df["SalePrice"],errors="coerce")
    for c in df.columns:
        if c in NOMINAL_COLUMNS and c in df:
            df[c]=df[c].map(lambda v: None if pd.isna(v) else str(int(v)) if isinstance(v,(int,float,np.integer,np.floating)) and float(v).is_integer() else str(v))
        elif c not in ("SalePrice","__record_id") and (c in NUMERIC_HINTS or pd.api.types.is_numeric_dtype(df[c])):
            df[c]=pd.to_numeric(df[c],errors="coerce")
    return df

def engineer(df, keys=None):
    x=df.copy(); keys=set(keys if keys is not None else [f['key'] for f in ENGINEERED if f['enabledByDefault']])
    for col in NOMINAL_COLUMNS:
        if col in x:x[col]=x[col].map(lambda v: None if pd.isna(v) else str(int(v)) if isinstance(v,(int,float,np.integer,np.floating)) and float(v).is_integer() else str(v))
    # Ordinal scales are encoded in their documented order; absence categories remain zero.
    for col,scale in ORDINAL_SCALES.items():
        if col in x:
            raw=x[col].map(lambda v: float(scale.index(str(v))) if pd.notna(v) and str(v) in scale else np.nan)
            if col in ORDINAL_ABSENCE_VALID: raw=raw.fillna(0)
            else: raw=raw.fillna(raw.median() if raw.notna().any() else 0)
            x[col]=raw
    def col(k): return pd.to_numeric(x[k],errors='coerce') if k in x else pd.Series(0.0,index=x.index)
    formulas={
      "TotalSF":col("TotalBsmtSF").fillna(0)+col("1stFlrSF").fillna(0)+col("2ndFlrSF").fillna(0),
      "TotalBathrooms":col("FullBath").fillna(0)+.5*col("HalfBath").fillna(0)+col("BsmtFullBath").fillna(0)+.5*col("BsmtHalfBath").fillna(0),
      "HouseAgeAtSale":col("YrSold").fillna(0)-col("YearBuilt").fillna(0),
      "YearsSinceRemodel":col("YrSold").fillna(0)-col("YearRemodAdd").fillna(0),
      "TotalPorchSF":sum((col(k).fillna(0) for k in ["WoodDeckSF","OpenPorchSF","EnclosedPorch","3SsnPorch","ScreenPorch"])),
      "TotalQualityScore":2*col("OverallQual").fillna(0)+sum((col(k).fillna(0) for k in ["ExterQual","KitchenQual","BsmtQual","GarageFinish","HeatingQC"])),
      "TotalGarageCapacity":col("GarageCars").fillna(0)*col("GarageArea").fillna(0),
      "LivAreaPerRoom":col("GrLivArea").fillna(0)/col("TotRmsAbvGrd").replace(0,np.nan).fillna(1),
      "HasPool":(col("PoolArea").fillna(0)>0).astype(float),
      "Remodeled":(col("YearRemodAdd").fillna(0)!=col("YearBuilt").fillna(0)).astype(float),
    }
    for k in keys:
        if k in formulas:x[k]=formulas[k]
    return x

def _resolved_params(algorithm, params=None):
    defaults=next((x["defaults"] for x in PRESETS if x["id"]==algorithm),{})
    return {**defaults,**(params or {})}

def _make_estimator(algorithm, params=None, random_state=42):
    from sklearn.dummy import DummyRegressor
    p=dict(params or {}); get=lambda camel,snake,default=None:p.get(camel,p.get(snake,default))
    if algorithm=="mean": return DummyRegressor(strategy="mean")
    if algorithm=="linear": return Ridge(alpha=float(p.get("alpha",1e-6)))
    if algorithm=="ridge": return Ridge(alpha=float(p.get("alpha",12)))
    if algorithm=="lasso": return Lasso(alpha=float(p.get("alpha",.0006)),max_iter=int(get("maxIter","max_iter",10000)))
    if algorithm=="elasticnet": return ElasticNet(alpha=float(p.get("alpha",.0006)),l1_ratio=float(get("l1Ratio","l1_ratio",.5)),max_iter=int(get("maxIter","max_iter",10000)),random_state=random_state)
    if algorithm=="tree": return DecisionTreeRegressor(max_depth=get("maxDepth","max_depth",7),min_samples_leaf=int(get("minSamplesLeaf","min_samples_leaf",5)),random_state=random_state)
    if algorithm=="rf": return RandomForestRegressor(n_estimators=int(get("nTrees","n_estimators",60)),max_depth=get("maxDepth","max_depth",12),min_samples_leaf=int(get("minSamplesLeaf","min_samples_leaf",2)),max_features=float(get("featureRatio","max_features",.35)),n_jobs=-1,random_state=random_state)
    if algorithm=="et": return ExtraTreesRegressor(n_estimators=int(get("nTrees","n_estimators",60)),max_depth=get("maxDepth","max_depth",14),min_samples_leaf=int(get("minSamplesLeaf","min_samples_leaf",2)),max_features=float(get("featureRatio","max_features",.5)),n_jobs=-1,random_state=random_state)
    if algorithm=="gb": return GradientBoostingRegressor(n_estimators=int(get("nTrees","n_estimators",220)),learning_rate=float(get("learningRate","learning_rate",.06)),max_depth=int(get("maxDepth","max_depth",3)),min_samples_leaf=int(get("minSamplesLeaf","min_samples_leaf",5)),max_features=get("featureRatio","max_features",.8),subsample=float(p.get("subsample",1)),loss="huber",random_state=random_state)
    if algorithm=="hgb": return HistGradientBoostingRegressor(max_iter=int(get("nTrees","max_iter",300)),learning_rate=float(get("learningRate","learning_rate",.07)),max_depth=int(get("maxDepth","max_depth",4)),min_samples_leaf=int(get("minSamplesLeaf","min_samples_leaf",8)),l2_regularization=2.0,max_bins=32,random_state=random_state)
    raise ValueError(f"Unknown algorithm: {algorithm}")

class SkewLogTransformer(BaseEstimator, TransformerMixin):
    """Fold-local log1p transform for nonnegative, strongly right-skewed columns."""
    def fit(self, X, y=None):
        values=np.asarray(X,dtype=float);self.log_mask_=[]
        for j in range(values.shape[1]):
            col=values[:,j];col=col[np.isfinite(col)]
            if len(col)<3 or np.min(col)<0:self.log_mask_.append(False);continue
            skew=float(pd.Series(col).skew())
            self.log_mask_.append(bool(np.isfinite(skew) and skew>.75))
        return self
    def transform(self, X):
        values=np.asarray(X,dtype=float).copy()
        for j,use_log in enumerate(self.log_mask_):
            if use_log:values[:,j]=np.log1p(np.maximum(values[:,j],0))
        return values
    def get_feature_names_out(self, input_features=None):
        return np.asarray(input_features if input_features is not None else [f"x{i}" for i in range(len(self.log_mask_))],dtype=object)

def _pipeline(X, estimator):
    num=list(X.select_dtypes(include=[np.number]).columns); cat=[c for c in X.columns if c not in num]
    numeric=Pipeline([("imputer",SimpleImputer(strategy="median",add_indicator=True,keep_empty_features=True)),("skew_log",SkewLogTransformer()),("scaler",StandardScaler())])
    categorical=Pipeline([("imputer",SimpleImputer(strategy="most_frequent",keep_empty_features=True)),("onehot",OneHotEncoder(handle_unknown="ignore",min_frequency=2))])
    pre=ColumnTransformer([("num",numeric,num),("cat",categorical,cat)],remainder="drop",sparse_threshold=0)
    return Pipeline([("preprocess",pre),("model",estimator)])

def _metric_pack(y, pred):
    y=np.asarray(y,dtype=float); pred=np.maximum(0,np.asarray(pred,dtype=float)); yl=np.log1p(y); pl=np.log1p(pred)
    return {"rmsle":float(np.sqrt(mean_squared_log_error(y,pred))),"maeLog":float(mean_absolute_error(yl,pl)),"r2Log":float(r2_score(yl,pl)),"maePrice":float(mean_absolute_error(y,pred)),"rmsePrice":float(np.sqrt(mean_squared_error(y,pred)))}

def _cross_validate(df, algorithm, params, folds=5, seed=42, engineered=None, feature_set="all"):
    params=_resolved_params(algorithm,params)
    engineered=[f["key"] for f in ENGINEERED if f["enabledByDefault"]] if engineered is None else list(engineered)
    df = df.copy() if isinstance(df,pd.DataFrame) else _records_df(df)
    d=engineer(df,engineered); y=pd.to_numeric(d.pop("SalePrice"),errors="coerce")
    if feature_set=="core": d=d[[c for c in d.columns if c in CORE_FEATURES or c in (engineered or []) or c.startswith("__")]]
    valid=y.notna() & (y>0); d=d.loc[valid].drop(columns=["__record_id"],errors="ignore"); y=np.log1p(y.loc[valid].to_numpy(dtype=float))
    if len(y)<4: raise ValueError("At least four priced training rows are required.")
    n_splits=max(2,min(int(folds),len(y))); kf=KFold(n_splits=n_splits,shuffle=True,random_state=seed)
    oof=np.zeros(len(y)); scores=[]
    for tr,te in kf.split(d):
        model=_pipeline(d.iloc[tr],_make_estimator(algorithm,params,seed))
        model.fit(d.iloc[tr],y[tr]); oof[te]=model.predict(d.iloc[te]); scores.append(float(np.sqrt(np.mean((y[te]-oof[te])**2))))
    return y,oof,scores

def _build_model(algorithm, params, train_df, engineered=None, seed=42, feature_set="all"):
    params=_resolved_params(algorithm,params)
    engineered=[f["key"] for f in ENGINEERED if f["enabledByDefault"]] if engineered is None else list(engineered)
    d=engineer(train_df,engineered); y=pd.to_numeric(d.pop("SalePrice"),errors="coerce");
    if feature_set=="core": d=d[[c for c in d.columns if c in CORE_FEATURES or c in (engineered or []) or c.startswith("__")]]
    valid=y.notna()&(y>0)
    X=d.loc[valid].drop(columns=["__record_id"],errors="ignore"); target=np.log1p(y.loc[valid].to_numpy(dtype=float))
    pipe=_pipeline(X,_make_estimator(algorithm,params,seed)); pipe.fit(X,target)
    return pipe,list(X.columns)

def serialize_model(model):
    b=io.BytesIO(); joblib.dump(model,b); return base64.b64encode(b.getvalue()).decode("ascii")
def deserialize_model(value): return joblib.load(io.BytesIO(base64.b64decode(value)))

def train(train_records, algorithm="ridge", params=None, folds=5, engineered=None, feature_set="all", seed=42):
    started=time.perf_counter(); engineered = [f["key"] for f in ENGINEERED if f["enabledByDefault"]] if engineered is None else list(engineered); params=_resolved_params(algorithm,params); df=_records_df(train_records); df=df[df.SalePrice.notna() & (df.SalePrice>0)]
    y,oof,scores=_cross_validate(df,algorithm,params or {},folds,seed,engineered,feature_set)
    model,features=_build_model(algorithm,params or {},df,engineered,seed,feature_set)
    pred=np.maximum(0,np.expm1(oof)); actual=np.expm1(y); metrics=_metric_pack(actual,pred)
    residual=y-oof; qs=np.quantile(residual,[.05,.25,.5,.75,.95]).tolist(); coverage=float(np.mean((residual>=qs[0])&(residual<=qs[-1])))
    importance=[]
    try:
        raw=model.named_steps["model"]
        if hasattr(raw,"feature_importances_"):
            vals=raw.feature_importances_;names=model.named_steps["preprocess"].get_feature_names_out();directions=["split"]*len(vals)
        elif hasattr(raw,"coef_"):
            signed=np.ravel(raw.coef_);vals=np.abs(signed);names=model.named_steps["preprocess"].get_feature_names_out();directions=["positive" if float(v)>=0 else "negative" for v in signed]
        else:
            sample_X=_records_df(train_records).drop(columns=["SalePrice","__record_id"],errors="ignore");sample_X=engineer(sample_X,engineered)
            if feature_set=="core":sample_X=sample_X[[c for c in sample_X.columns if c in CORE_FEATURES or c in engineered]]
            sample_y=np.log1p(pd.to_numeric(_records_df(train_records).SalePrice,errors="coerce").fillna(0).clip(lower=0))
            take=min(300,len(sample_X));perm=permutation_importance(model,sample_X.iloc[:take],sample_y.iloc[:take],n_repeats=3,random_state=42,scoring="neg_root_mean_squared_error",n_jobs=-1);vals=perm.importances_mean;names=sample_X.columns;directions=["split"]*len(vals)
        if len(vals):
            importance=[{"name":str(n),"value":float(max(0,v)),"direction":directions[i]} for i,(n,v) in enumerate(zip(names,vals))]
            importance=sorted(importance,key=lambda x:x["value"],reverse=True)[:40]
    except Exception: pass
    if algorithm=="mean":importance=[]
    metrics.update({"algorithm":algorithm,"foldScores":scores,"cvStd":float(np.std(scores)),"trainMs":int((time.perf_counter()-started)*1000),"inferMsPerRow":0,"nFeatures":len(features),"nRows":len(df),"params":params or {}})
    defaults={}
    raw=df.drop(columns=["SalePrice","__record_id"],errors="ignore")
    for c in raw.columns:
        if pd.api.types.is_numeric_dtype(raw[c]):
            v=pd.to_numeric(raw[c],errors="coerce").median();defaults[c]=float(v) if pd.notna(v) else 0.0
        else:
            mode=raw[c].dropna().mode();defaults[c]=str(mode.iloc[0]) if len(mode) else "NA"
    return {"algorithm":algorithm,"label":next((x["label"] for x in PRESETS if x["id"]==algorithm),algorithm),"metrics":metrics,"residualQuantiles":qs,"intervalCoverage":coverage,"importances":importance,"features":features,"defaults":defaults,"engineered":engineered,"featureSet":feature_set,"modelB64":serialize_model(model),"createdAt":pd.Timestamp.utcnow().isoformat()}

def predict(artifact, row):
    model=deserialize_model(artifact["modelB64"]); full_row={**(artifact.get("defaults",{}) or {}),**row}; frame=engineer(pd.DataFrame([full_row]),artifact.get("engineered",[])); frame=frame.drop(columns=["SalePrice","__record_id"],errors="ignore"); frame=frame.reindex(columns=artifact.get("features",list(frame.columns))); value=float(model.predict(frame)[0]); qs=artifact.get("residualQuantiles",[-.3,0,0,0,.3]); price=max(1000,float(np.expm1(value)))
    return {"price":price,"logPrice":value,"low":max(1000,float(np.expm1(value+(qs[0] if qs else -.3)))),"high":float(np.expm1(value+(qs[-1] if qs else .3))),"intervalCoverage":artifact.get("intervalCoverage",.9)}

def importance(artifact, train_records, limit=30): return artifact.get("importances",[])[:limit]

def similar_records(artifact, row, records, k=5):
    df=_records_df(records); df=df[df.SalePrice.notna()]
    if df.empty:return []
    cols=[c for c in row if c in df.columns and isinstance(row[c],(int,float)) and pd.api.types.is_numeric_dtype(df[c])]
    if not cols:return []
    base=df[cols].apply(pd.to_numeric,errors="coerce"); query=pd.DataFrame([{c:row.get(c) for c in cols}]); med=base.median(); base=base.fillna(med); query=query.fillna(med)
    scale=base.std().replace(0,1).fillna(1); z=(base-query.iloc[0])/scale; dist=np.sqrt((z*z).sum(axis=1)); ix=dist.nsmallest(k).index
    out=[]
    for i in ix:
        rec=df.loc[i]; out.append({"id":int(rec.get("__record_id",i+1) or i+1),"price":float(rec.SalePrice),"distance":float(dist.loc[i]),"neighborhood":str(rec.get("Neighborhood") or "" ) or None,"grLivArea":float(rec.get("GrLivArea") or 0),"overallQual":float(rec.get("OverallQual") or 0),"yearBuilt":float(rec.get("YearBuilt") or 0),"garageCars":float(rec.get("GarageCars") or 0)})
    return out

def detect_anomalies(records, artifact=None, limit=40, methods=None):
    df=_records_df(records); numeric=df.select_dtypes(include=[np.number]).drop(columns=["SalePrice","__record_id"],errors="ignore").replace([np.inf,-np.inf],np.nan)
    if numeric.empty:return {"anomalies":[]}
    X=SimpleImputer(strategy="median").fit_transform(numeric); n=len(X); scores=np.zeros(n); reasons=[[] for _ in range(n)]
    methods=methods or ["isolation","lof","statistical","residual"]
    if "isolation" in methods and n>=10:
        iso=IsolationForest(n_estimators=100,contamination="auto",random_state=7).fit(X); s=-iso.score_samples(X); s=(s-s.min())/(s.max()-s.min()+1e-9); scores+=s
        for i in np.where(s>np.quantile(s,.9))[0]:reasons[i].append("Isolation Forest flagged this row as isolated.")
    if "lof" in methods and n>=22:
        lof=LocalOutlierFactor(n_neighbors=min(20,n-1)); raw=-lof.fit_predict(X).astype(float); vals=-lof.negative_outlier_factor_; vals=(vals-vals.min())/(vals.max()-vals.min()+1e-9); scores+=vals
        for i in np.where(vals>np.quantile(vals,.9))[0]:reasons[i].append("Local density is much lower than nearby records (LOF).")
    if "statistical" in methods:
        q1=np.nanquantile(X,.25,axis=0); q3=np.nanquantile(X,.75,axis=0); iqr=q3-q1; mask=((X<q1-1.5*iqr)|(X>q3+1.5*iqr)); stat=mask.mean(axis=1); scores+=stat
        for i in np.where(stat>0)[0]:reasons[i].append("One or more numeric features are outside the 1.5×IQR range.")
    if "residual" in methods and artifact and "SalePrice" in df:
        prices=pd.to_numeric(df["SalePrice"],errors="coerce").to_numpy(dtype=float); residual=np.zeros(n); valid=np.isfinite(prices)&(prices>0)
        for i in np.where(valid)[0]:
            try:
                row=df.iloc[i].drop(labels=["SalePrice","__record_id"],errors="ignore").where(pd.notna(df.iloc[i]),None).to_dict()
                residual[i]=abs(float(np.log1p(prices[i])-predict_artifact(artifact,row)["logPrice"]))
            except Exception: residual[i]=0
        rscore=residual/(np.nanmax(residual)+1e-9); scores+=rscore
        for i in np.where(rscore>.25)[0]:reasons[i].append("Observed sale price differs substantially from the model prediction.")
    scores=scores/max(len(methods),1); order=np.argsort(scores)[::-1][:max(1,limit)]; out=[]
    for i in order:
        if scores[i]<=0:continue
        feats=[]
        for c in numeric.columns:
            v=df.iloc[i][c]
            if pd.notna(v):feats.append({"name":c,"value":float(v),"note":"Numeric feature considered during anomaly scoring."})
        price=df.iloc[i].get("SalePrice")
        category="unusual-property"
        rawrow=df.iloc[i]
        impossible=any(c in rawrow and pd.notna(rawrow[c]) and float(rawrow[c])<0 for c in ["LotArea","GrLivArea","TotalBsmtSF","GarageArea","GarageCars"])
        if impossible:category="data-entry"
        elif artifact and pd.notna(price):
            try:
                row=rawrow.drop(labels=["SalePrice","__record_id"],errors="ignore").where(pd.notna(rawrow),None).to_dict(); pred=predict_artifact(artifact,row)["logPrice"]; residual=abs(float(np.log1p(price)-pred))
                if residual>0.35:category="model-error";reasons[i].append("The model residual is unusually large for this property.")
            except Exception:pass
        elif scores[i]>.65:category="out-of-distribution"
        out.append({"id":int(df.iloc[i].get("__record_id",i+1) or i+1),"score":float(scores[i]),"category":category,"reasons":reasons[i] or ["Combined anomaly score is elevated."],"features":feats[:8],"price":float(price) if pd.notna(price) else None,"neighborhood":str(df.iloc[i].get("Neighborhood")) if pd.notna(df.iloc[i].get("Neighborhood")) else None})
    return {"anomalies":out,"summary":{"scanned":n,"flagged":len(out),"duplicates":int(df.duplicated().sum()),"isoMean":float(np.mean(scores)),"residualStd":0}}

def compare_models(records, algorithms=None, folds=5, engineered=None, feature_set="all"):
    algorithms=algorithms or [p["id"] for p in PRESETS if p["id"] not in ("blend","stack")]; rows=[]
    for a in algorithms:
        if a in ("blend","stack"):continue
        t=time.perf_counter()
        try:
            y,pred,scores=_cross_validate(records,a,{},folds,42,engineered,feature_set); rmsle=float(np.sqrt(np.mean((y-pred)**2)))
            rows.append({"algorithm":a,"label":next((p["label"] for p in PRESETS if p["id"]==a),a),"family":next((p["family"] for p in PRESETS if p["id"]==a),"model"),"rmsle":rmsle,"foldScores":scores,"cvStd":float(np.std(scores)),"durationMs":int((time.perf_counter()-t)*1000),"params":{},"status":"completed"})
        except Exception as e: rows.append({"algorithm":a,"label":a,"family":"model","rmsle":None,"foldScores":[],"cvStd":0,"durationMs":int((time.perf_counter()-t)*1000),"params":{},"status":f"failed: {e}"})
    return sorted(rows,key=lambda r:r["rmsle"] if r["rmsle"] is not None else 999)

def train_ensemble(records, mode="blend", members=None, folds=5, engineered=None, feature_set="all"):
    from sklearn.linear_model import Ridge as MetaRidge
    from sklearn.model_selection import KFold
    members=members or ["ridge","gb","rf"]; members=[m for m in members if m not in ("blend","stack")]
    if len(members)<2:members=["ridge","gb"]
    base=[];oofs=[];rms=[];y=None
    for m in members:
        a=train(records,m,{},folds,engineered,feature_set);base.append(a)
        y,oof,_=_cross_validate(records,m,{},folds,42,engineered,feature_set);oofs.append(oof);rms.append(float(np.sqrt(np.mean((y-oof)**2))))
    weights=(1/np.square(np.maximum(rms,1e-5)));weights=(weights/weights.sum()).tolist()
    matrix=np.column_stack(oofs);meta_b64=None
    if mode=="stack":
        # Honest fold-wise meta predictions for reported CV quality; final meta learner
        # is then fitted on all OOF base predictions for future single-row inference.
        meta_oof=np.zeros(len(y)); kf=KFold(n_splits=max(2,min(int(folds),len(y))),shuffle=True,random_state=42)
        for tr,te in kf.split(matrix):
            fold_meta=MetaRidge(alpha=1.0).fit(matrix[tr],y[tr]);meta_oof[te]=fold_meta.predict(matrix[te])
        final_meta=MetaRidge(alpha=1.0).fit(matrix,y);meta_b64=serialize_model(final_meta);pred=meta_oof
    else:pred=np.sum(matrix*np.asarray(weights)[None,:],axis=1)
    residual=y-pred;qs=np.quantile(residual,[.05,.25,.5,.75,.95]).tolist();coverage=float(np.mean((residual>=qs[0])&(residual<=qs[-1])))
    metric_pack=_metric_pack(np.expm1(y),np.expm1(pred));score=float(np.sqrt(np.mean(residual**2)))
    metric_pack.update({"algorithm":mode,"rmsle":score,"foldScores":rms,"cvStd":float(np.std(rms)),"trainMs":sum(x['metrics']['trainMs'] for x in base),"inferMsPerRow":0,"nFeatures":sum(x['metrics']['nFeatures'] for x in base),"nRows":base[0]['metrics']['nRows'],"params":{"members":[{"algorithm":m,"weight":w} for m,w in zip(members,weights)]}})
    combined={}
    for w,a in zip(weights,base):
        for f in a.get("importances",[]):combined[f["name"]]=combined.get(f["name"],0)+float(f["value"])*w
    importances=[{"name":k,"value":v} for k,v in sorted(combined.items(),key=lambda kv:kv[1],reverse=True)[:40]]
    effective_engineered=[f["key"] for f in ENGINEERED if f["enabledByDefault"]] if engineered is None else list(engineered)
    return {"algorithm":mode,"label":"Weighted Blend" if mode=="blend" else "Stacked Generalisation","metrics":metric_pack,"members":[{"weight":w,"artifact":a} for w,a in zip(weights,base)],"metaModelB64":meta_b64,"residualQuantiles":qs,"intervalCoverage":coverage,"importances":importances,"engineered":effective_engineered,"featureSet":feature_set,"createdAt":pd.Timestamp.utcnow().isoformat()}

def predict_artifact(artifact,row):
    if "members" not in artifact:return predict(artifact,row)
    vals=[predict(x["artifact"],row)["logPrice"] for x in artifact["members"]]; logp=float(deserialize_model(artifact["metaModelB64"]).predict([vals])[0]) if artifact.get("metaModelB64") else float(sum(v*x["weight"] for v,x in zip(vals,artifact["members"]))); qs=artifact.get("residualQuantiles",[-.3,0,0,0,.3]); return {"price":max(1000,float(np.expm1(logp))),"logPrice":logp,"low":max(1000,float(np.expm1(logp+qs[0]))),"high":float(np.expm1(logp+qs[-1])),"intervalCoverage":artifact.get("intervalCoverage",.9)}

def optimize(records, algorithm="ridge", trials=10, engineered=None, feature_set="all"):
    import random, time
    rng=random.Random(42); trials=max(4,min(30,int(trials))); candidates=[]
    baseline_params=next((x["defaults"] for x in PRESETS if x["id"]==algorithm),{})
    y0,p0,_=_cross_validate(records,algorithm,baseline_params,5,42,engineered,feature_set);baseline=float(np.sqrt(np.mean((y0-p0)**2)))
    for i in range(trials):
        started=time.perf_counter()
        if algorithm in ("ridge","linear","lasso","elasticnet"):
            p={"alpha":10**rng.uniform(-5,2)}
            if algorithm=="elasticnet":p["l1Ratio"]=rng.uniform(.05,.95)
        elif algorithm in ("rf","et","tree"):
            p={"nTrees":rng.choice([30,50,80,120]),"maxDepth":rng.choice([5,7,10,14,18]),"minSamplesLeaf":rng.choice([1,2,3,5,8]),"featureRatio":rng.uniform(.25,.9)}
        elif algorithm=="hgb":p={"nTrees":rng.choice([100,180,260,340]),"learningRate":rng.uniform(.02,.15),"maxDepth":rng.choice([2,3,4,5]),"minSamplesLeaf":rng.choice([5,8,12,20])}
        elif algorithm=="gb":p={"nTrees":rng.choice([80,140,220,320]),"learningRate":rng.uniform(.02,.12),"maxDepth":rng.choice([2,3,4,5]),"minSamplesLeaf":rng.choice([2,5,8,12]),"featureRatio":rng.uniform(.5,1),"subsample":rng.uniform(.65,1)}
        else:p={}
        try:
            y,pred,scores=_cross_validate(records,algorithm,p,3,42+i,engineered,feature_set);score=float(np.sqrt(np.mean((y-pred)**2)))
            candidates.append({"number":i+1,"params":p,"rmsle":score,"durationMs":int((time.perf_counter()-started)*1000),"stage":"screen","pruned":False,"status":"completed"})
        except Exception as e:candidates.append({"number":i+1,"params":p,"rmsle":None,"durationMs":int((time.perf_counter()-started)*1000),"stage":"screen","pruned":True,"status":f"failed: {e}"})
    good=sorted([c for c in candidates if c["rmsle"] is not None],key=lambda c:c["rmsle"])
    if not good:raise ValueError("All optimization trials failed.")
    cutoff=float(np.median([c["rmsle"] for c in good]));survivors=good[:max(2,int(np.ceil(len(good)*.5)))]
    for c in good:
        if c not in survivors:c["pruned"]=True;c["stage"]="pruned"
    finalists=[]
    for c in survivors:
        started=time.perf_counter()
        try:
            y,pred,scores=_cross_validate(records,algorithm,c["params"],5,142+c["number"],engineered,feature_set);c["rmsle"]=float(np.sqrt(np.mean((y-pred)**2)));c["foldScores"]=scores;c["durationMs"]+=int((time.perf_counter()-started)*1000);c["stage"]="final";finalists.append(c)
        except Exception as e:c["pruned"]=True;c["status"]=f"failed: {e}"
    finalists=sorted(finalists,key=lambda c:c["rmsle"])
    if not finalists:raise ValueError("All final optimization trials failed.")
    best=finalists[0]
    return {"algorithm":algorithm,"best":{"params":best["params"],"rmsle":best["rmsle"]},"trials":candidates,"baselineRmsle":baseline,"improvementPct":(baseline-best["rmsle"])/max(baseline,1e-9)*100,"searchMs":sum(c["durationMs"] for c in candidates)}

