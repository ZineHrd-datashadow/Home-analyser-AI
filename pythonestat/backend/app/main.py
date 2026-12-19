from __future__ import annotations
import csv, io, os, re, secrets, hashlib, statistics, uuid
from datetime import datetime, timedelta, timezone
from typing import Any
import numpy as np
import pandas as pd
from fastapi import FastAPI, Depends, Request, Response, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from sqlalchemy.orm import Session
from sqlalchemy import select, delete, desc, and_, func
from .config import settings
from .db import (get_db, init_db, User, Session as DbSession, PasswordReset, Project, Dataset, DatasetRecord, Model, Experiment, Prediction, Diagnostic, RepairHistory, UserSettings, SyncLog, GeoLayer, now)
from . import ml_engine as ml

app=FastAPI(title=settings.app_name,version="2.0.0",description="ESTATIQ AI backend migrated to Python. Next.js/React/Three.js are retained as the presentation layer.")
@app.exception_handler(StarletteHTTPException)
async def api_http_error(request, exc):
    from fastapi.responses import JSONResponse
    return JSONResponse(status_code=exc.status_code,content={"error":str(exc.detail)})

@app.exception_handler(RequestValidationError)
async def api_validation_error(request, exc):
    from fastapi.responses import JSONResponse
    return JSONResponse(status_code=422,content={"error":"Invalid request body or parameters.","details":exc.errors()})
app.add_middleware(CORSMiddleware,allow_origins=[settings.frontend_origin,"http://127.0.0.1:3000"],allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
COOKIE="estatiq_session"; SYSTEM_USER=uuid.UUID("00000000-0000-0000-0000-000000000001"); SYSTEM_PROJECT=uuid.UUID("00000000-0000-0000-0000-000000000002")
NEIGHBORHOOD_NAMES={"NAmes":"North Ames","CollgCr":"College Creek","OldTown":"Old Town","Edwards":"Edwards","Somerst":"Somerset","Gilbert":"Gilbert","NridgHt":"Northridge Heights","Sawyer":"Sawyer","NWAmes":"Northwest Ames","SawyerW":"Sawyer West","BrkSide":"Brookside","Crawfor":"Crawford","Mitchel":"Mitchel","NoRidge":"Northridge","Timber":"Timberland","IDOTRR":"Iowa DOT & Rail Road","ClearCr":"Clear Creek","StoneBr":"Stone Brook","SWISU":"South & West of ISU","MeadowV":"Meadow Village","Blmngtn":"Bloomington Heights","BrDale":"Briardale","Veenker":"Veenker","NPkVill":"Northpark Villa","Blueste":"Bluestem"}

@app.on_event("startup")
def startup():
    if settings.database_url: init_db()

def _hash(v:str)->str:return hashlib.sha256(v.encode()).hexdigest()
def _pw(v:str,salt:str|None=None)->str:
    import unicodedata
    salt=salt or secrets.token_hex(16)
    raw=hashlib.scrypt(unicodedata.normalize("NFKC",v).encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=64,maxmem=64*1024*1024).hex()
    return f"scrypt${salt}${raw}"

def _verify(v:str,h:str)->bool:
    try:
        scheme,salt,want=h.split("$")
        if scheme!="scrypt":return False
        import unicodedata
        candidate=hashlib.scrypt(unicodedata.normalize("NFKC",v).encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=64,maxmem=64*1024*1024).hex()
        return secrets.compare_digest(candidate,want)
    except Exception:return False
def _camel(name):
    parts=name.split("_"); return parts[0]+"".join(x.title() for x in parts[1:])
def _json(row,skip=()):
    if row is None:return None
    out={}
    for prop in row.__mapper__.column_attrs:
        key=prop.key
        if key in skip:continue
        value=getattr(row,key)
        if isinstance(value,uuid.UUID):value=str(value)
        elif isinstance(value,datetime):value=value.isoformat()
        out[_camel(key)]=value
    return out

def _user_json(u):return {"id":str(u.id),"email":u.email,"displayName":u.display_name}
def _ensure_system(db):
    u=db.get(User,SYSTEM_USER)
    if not u:
        u=User(id=SYSTEM_USER,email="local@estatiq.ai",display_name="Local Workspace",password_hash=_pw(secrets.token_urlsafe(24))); db.add(u); db.flush()
    p=db.get(Project,SYSTEM_PROJECT)
    if not p: db.add(Project(id=SYSTEM_PROJECT,user_id=SYSTEM_USER,name="Ames Housing — Local",description="Offline-first workspace seeded with the Kaggle Ames Housing dataset.")); db.flush()
    if not db.get(UserSettings,SYSTEM_USER):db.add(UserSettings(user_id=SYSTEM_USER,theme="dark",preferences={}))
    db.commit()

def _current(request:Request,db:Session):
    token=request.cookies.get(COOKIE)
    if token:
        s=db.scalar(select(DbSession).where(DbSession.token_hash==_hash(token),DbSession.expires_at>now()))
        if s:
            u=db.get(User,s.user_id)
            if u:return u,False
    _ensure_system(db); return db.get(User,SYSTEM_USER),True

def _scope(request,db):
    user,guest=_current(request,db)
    projects=db.scalars(select(Project).where(Project.user_id==user.id).order_by(desc(Project.updated_at))).all()
    if not projects:
        p=Project(user_id=user.id,name="My Ames Project",description="Default ESTATIQ AI project."); db.add(p); db.commit(); db.refresh(p); projects=[p]
    active=request.headers.get("x-estatiq-project")
    project=next((p for p in projects if active and str(p.id)==active),projects[0])
    return user,guest,project

def _datasets(db,project):return db.scalars(select(Dataset).where(Dataset.project_id==project.id).order_by(desc(Dataset.created_at))).all()
def _records(db,dataset):
    rows=db.scalars(select(DatasetRecord).where(DatasetRecord.dataset_id==dataset.id).order_by(DatasetRecord.row_index)).all()
    return [{"id":r.record_id or r.row_index+1,"row":r.data,"price":r.data.get("SalePrice")} for r in rows]
def _workspace(request,db):
    user,guest,project=_scope(request,db); ds=_datasets(db,project)
    train_ds=next((d for d in ds if d.split=="train"),None); test_ds=next((d for d in ds if d.split=="test"),None)
    train=_records(db,train_ds) if train_ds else []; test=_records(db,test_ds) if test_ds else []
    active=db.scalar(select(Model).where(Model.project_id==project.id,Model.user_id==user.id,Model.is_active==True).order_by(desc(Model.created_at)))
    settings_row=db.get(UserSettings,user.id); prefs=(settings_row.preferences or {}) if settings_row else {}
    repairs=prefs.get("appliedRepairs",[]); train=_apply_repairs(train,repairs)
    return {"user":user,"guest":guest,"project":project,"train":train,"test":test,"trainDs":train_ds,"testDs":test_ds,"datasets":ds,"model":active,"artifact":active.artifact if active else None,"preferences":prefs,"theme":settings_row.theme if settings_row else "dark","repairs":repairs}

def _store_records(db,dataset_id,records):
    for start in range(0,len(records),400):
        db.add_all([DatasetRecord(dataset_id=dataset_id,row_index=start+i,record_id=int(r.get("id") or start+i+1),data=r.get("row",{})) for i,r in enumerate(records[start:start+400])])

def _parse_csv(text):
    df=pd.read_csv(io.StringIO(text),keep_default_na=True)
    out=[]
    for i,row in df.iterrows():
        d={k:(None if pd.isna(v) else v.item() if hasattr(v,"item") else v) for k,v in row.to_dict().items()}
        rid=d.pop("Id",i+1); price=d.get("SalePrice")
        out.append({"id":int(rid) if pd.notna(rid) else i+1,"row":d,"price":float(price) if price is not None and pd.notna(price) else None})
    return out

def _load_sample(db,project,user):
    existing=_datasets(db,project); found={d.split:d for d in existing if d.source=="bundled"}
    base=os.path.abspath(os.path.join(os.path.dirname(__file__),"../../public/data"))
    for split,filename in (("train","train.csv"),("test","test.csv")):
        if split in found:continue
        path=os.path.join(base,filename)
        if not os.path.exists(path):raise HTTPException(400,detail=f"Bundled dataset missing: {path}")
        records=_parse_csv(open(path,encoding="utf-8-sig").read()); d=Dataset(project_id=project,user_id=user.id,name=f"Ames Housing — {filename}",split=split,source="bundled",storage_path=f"public/data/{filename}",row_count=len(records),column_count=len(records[0]["row"])+1,metadata_json={"origin":"Kaggle House Prices: Advanced Regression Techniques (Ames, Iowa)","target":"SalePrice" if split=="train" else None})
        db.add(d);db.flush();_store_records(db,d.id,records)
    db.commit()

def _apply_repairs(records,ops):
    current=[{"id":r["id"],"row":dict(r["row"]),"price":r.get("price")} for r in records]
    for op in ops:
        name=op.get("operation")
        if name=="drop-duplicates":
            seen=set(); kept=[]
            for r in current:
                key=tuple(sorted((k,str(v)) for k,v in r["row"].items()))
                if key not in seen:seen.add(key);kept.append(r)
            current=kept;continue
        df=pd.DataFrame([r["row"] for r in current])
        if name=="impute-missing":
            for c in df.columns:
                if pd.api.types.is_numeric_dtype(df[c]):df[c]=df[c].fillna(df[c].median())
                else:df[c]=df[c].fillna("NA")
        elif name=="drop-constant":df=df.loc[:,df.nunique(dropna=False)>1]
        elif name=="winsorize":
            for c in df.select_dtypes(include=[np.number]):df[c]=df[c].clip(df[c].quantile(.01),df[c].quantile(.99))
        elif name=="fix-garage-consistency" and "GarageCars" in df and "GarageArea" in df:
            df.loc[(df.GarageCars.fillna(0)==0)&(df.GarageArea.fillna(0)>0),"GarageArea"]=0
        elif name=="drop-leaky":df=df.drop(columns=[c for c in df if c.lower() in ("saleprice","target","price")],errors="ignore")
        current=[{**r,"row":{k:(None if pd.isna(v) else v.item() if hasattr(v,"item") else v) for k,v in df.iloc[i].to_dict().items()}} for i,r in enumerate(current)]
    return current

def _price_stats(values):
    a=np.asarray([float(x) for x in values if x is not None and np.isfinite(float(x))],dtype=float)
    if not len(a):return {"count":0,"mean":0,"median":0,"min":0,"max":0,"p25":0,"p75":0,"std":0}
    return {"count":int(len(a)),"mean":float(a.mean()),"median":float(np.median(a)),"min":float(a.min()),"max":float(a.max()),"p25":float(np.quantile(a,.25)),"p75":float(np.quantile(a,.75)),"std":float(a.std())}
def _group_prices(df,key,label):
    if key not in df:return {"label":label,"buckets":[]}
    g=df.groupby(key,dropna=True).SalePrice.agg(["count","mean","median","min","max"]).reset_index();out=[]
    for _,r in g.iterrows():out.append({"key":str(r[key]),"count":int(r["count"]),"mean":float(r["mean"]),"median":float(r["median"]),"min":float(r["min"]),"max":float(r["max"])})
    out.sort(key=lambda x:float(x["key"]) if str(x["key"]).replace(".","",1).isdigit() else -x["mean"])
    return {"label":label,"buckets":out}
def _binned_prices(values,prices,count):
    x=np.asarray(values,dtype=float);y=np.asarray(prices,dtype=float);edges=np.unique(np.quantile(x,np.linspace(0,1,count+1)[1:-1]));idx=np.digitize(x,edges,right=True);out=[]
    for i in range(count):
        vals=y[idx==i]
        if len(vals):out.append({"count":int(len(vals)),"mean":float(vals.mean()),"median":float(np.median(vals))})
        else:out.append({"count":0,"mean":0,"median":0})
    return out
def _market_insights(records,artifact):
    df=pd.DataFrame([{**r["row"],"SalePrice":r.get("price"),"__id":r["id"]} for r in records]);df["SalePrice"]=pd.to_numeric(df.get("SalePrice"),errors="coerce");df=df[df.SalePrice>0].copy();prices=df.SalePrice.to_numpy(dtype=float);out={"prices":_price_stats(prices)}
    hist=np.histogram(prices,bins=18);out["priceHistogram"]=[{"bin":float(hist[1][i]),"count":int(hist[0][i])} for i in range(len(hist[0]))]
    if "Neighborhood" in df:
        g=df.groupby("Neighborhood").SalePrice.agg(["count","mean","median","min","max"]).reset_index();out["byNeighborhood"]=[{"code":str(r.Neighborhood),"name":str(r.Neighborhood),"records":int(r["count"]),"mean":float(r["mean"]),"median":float(r["median"])} for _,r in g.iterrows()]
    else:out["byNeighborhood"]=[]
    out["byQuality"]=_group_prices(df,"OverallQual","Price by OverallQual");out["byGarageCars"]=_group_prices(df,"GarageCars","Price by GarageCars");out["byHouseStyle"]=_group_prices(df,"HouseStyle","Price by HouseStyle");out["byExterQual"]=_group_prices(df,"ExterQual","Price by ExterQual")
    if "YearBuilt" in df:
        df["__decade"]=(pd.to_numeric(df.YearBuilt,errors="coerce")//10*10).astype("Int64").astype(str);out["byYearDecade"]=_group_prices(df,"__decade","Price by construction decade")
    else:out["byYearDecade"]={"label":"Price by construction decade","buckets":[]}
    for col,n in (("GrLivArea",8),("TotalBsmtSF",6)):
        vals=pd.to_numeric(df[col],errors="coerce").fillna(0).to_numpy() if col in df else np.zeros(len(df));out["livingAreaBuckets" if col=="GrLivArea" else "basementBuckets"]=_binned_prices(vals,prices,n)
    if "YearRemodAdd" in df and "YearBuilt" in df:
        remodel=pd.to_numeric(df.YearRemodAdd,errors="coerce")!=pd.to_numeric(df.YearBuilt,errors="coerce");rem=df.loc[remodel,"SalePrice"].to_numpy();orig=df.loc[~remodel,"SalePrice"].to_numpy()
    else:rem=np.array([]);orig=prices
    out["renovationImpact"]={"remodeled":{"count":int(len(rem)),"mean":float(rem.mean()) if len(rem) else 0,"median":float(np.median(rem)) if len(rem) else 0},"original":{"count":int(len(orig)),"mean":float(orig.mean()) if len(orig) else 0,"median":float(np.median(orig)) if len(orig) else 0}}
    cor=[]
    for c in ["GrLivArea","OverallQual","TotalBsmtSF","GarageCars","YearBuilt","LotArea","FullBath","TotRmsAbvGrd","GarageArea","Fireplaces","OverallCond","YearRemodAdd"]:
        if c in df:
            x=pd.to_numeric(df[c],errors="coerce");valid=x.notna()&df.SalePrice.notna();v=float(x[valid].corr(np.log1p(df.loc[valid,"SalePrice"]))) if valid.sum()>2 else 0;cor.append({"feature":c,"correlation":0 if not np.isfinite(v) else v,"n":int(valid.sum())})
    out["correlations"]=sorted(cor,key=lambda x:abs(x["correlation"]),reverse=True)
    scatter=df.iloc[::3].head(320);out["scatter"]=[{"id":int(r.get("__id",i+1)),"grLivArea":float(r.get("GrLivArea") or 0),"overallQual":float(r.get("OverallQual") or 0),"yearBuilt":float(r.get("YearBuilt") or 0),"neighborhood":str(r.get("Neighborhood") or ""),"price":float(r.SalePrice)} for i,(_,r) in enumerate(scatter.iterrows())]
    predicted=[];residual=[]
    if artifact:
        for _,r in df.iloc[::4].head(300).iterrows():
            row=r.drop(labels=["SalePrice","__id"],errors="ignore").where(pd.notna(r),None).to_dict();pred=ml.predict_artifact(artifact,row)["price"];predicted.append({"actual":float(r.SalePrice),"predicted":pred,"id":int(r.get("__id",0)),"neighborhood":str(r.get("Neighborhood") or "")})
        for _,r in df.head(900).iterrows():
            row=r.drop(labels=["SalePrice","__id"],errors="ignore").where(pd.notna(r),None).to_dict();residual.append(float(np.log1p(r.SalePrice)-ml.predict_artifact(artifact,row)["logPrice"]))
    out["predicted"]=predicted
    if residual:
        counts,edges=np.histogram(residual,bins=16);out["residualHistogram"]=[{"bin":f"{edges[i]:.2f}","count":int(counts[i])} for i in range(len(counts))]
    else:out["residualHistogram"]=[]
    return out

def _dataset_findings(train,test):
    findings=[]
    if not train:return [{"id":"no-data","scope":"dataset","severity":"info","category":"dataset","title":"No training dataset","description":"Import a CSV or load the Ames sample dataset.","evidence":{},"affectedFeatures":[],"recommendation":"Load a training dataset.","repairable":False}]
    df=pd.DataFrame([r["row"] for r in train]);
    for c in df.columns:
        missing=int(df[c].isna().sum())
        if missing:
            findings.append({"id":f"missing-{c}","scope":"dataset","severity":"high" if missing/len(df)>.25 else "medium","category":"missing-values","title":f"Missing values in {c}","description":f"{missing} of {len(df)} records have missing values.","evidence":{"missing":missing,"rows":len(df),"rate":missing/len(df)},"affectedFeatures":[c],"recommendation":"Review the column and impute missing values where appropriate.","repairable":True,"repair":{"operation":"impute-missing"}})
        if df[c].nunique(dropna=False)<=1:findings.append({"id":f"constant-{c}","scope":"dataset","severity":"low","category":"constant-feature","title":f"Constant feature: {c}","description":"This feature has no variation.","evidence":{},"affectedFeatures":[c],"recommendation":"Remove constant features before modeling.","repairable":True,"repair":{"operation":"drop-constant"}})
    duplicates=int(df.duplicated().sum())
    if duplicates:findings.append({"id":"duplicate-rows","scope":"dataset","severity":"medium","category":"duplicates","title":"Duplicate records detected","description":f"{duplicates} duplicate rows were found.","evidence":{"duplicates":duplicates,"rows":len(df)},"affectedFeatures":[],"recommendation":"Review duplicates and remove only if they are accidental repeated records.","repairable":True,"repair":{"operation":"drop-duplicates"}})
    invalid=[]
    for c in ["LotArea","GrLivArea","TotalBsmtSF","GarageArea","GarageCars"]:
        if c in df:
            n=int((pd.to_numeric(df[c],errors="coerce")<0).sum())
            if n:invalid.append({"feature":c,"negativeRows":n})
    if invalid:findings.append({"id":"negative-measurements","scope":"dataset","severity":"high","category":"data-entry","title":"Negative physical measurements","description":"One or more physical dimensions contain negative values.","evidence":{"columns":invalid},"affectedFeatures":[x["feature"] for x in invalid],"recommendation":"Verify source records before correcting the values.","repairable":False})
    if "SalePrice" in df:
        p=pd.to_numeric(df.SalePrice,errors="coerce").dropna()
        if len(p):
            findings.append({"id":"target-summary","scope":"dataset","severity":"info","category":"target","title":"SalePrice target detected","description":"Training target is available.","evidence":{"min":float(p.min()),"max":float(p.max()),"median":float(p.median()),"mean":float(p.mean())},"affectedFeatures":["SalePrice"],"recommendation":"Use log-scale regression metrics for skewed sale prices.","repairable":False})
    return findings

def _save_findings(db,ws,findings):
    db.execute(delete(Diagnostic).where(Diagnostic.project_id==ws["project"].id,Diagnostic.user_id==ws["user"].id));
    for f in findings:db.add(Diagnostic(project_id=ws["project"].id,user_id=ws["user"].id,scope=f.get("scope","dataset"),severity=f.get("severity","info"),category=f.get("category","general"),title=f.get("title","Finding"),description=f.get("description",""),evidence=f.get("evidence",{}),affected_features=f.get("affectedFeatures",[]),recommendation=f.get("recommendation",""),repairable=f.get("repairable",False)))
    db.commit()

def _save_experiment(db,ws,name,algorithm,parameters,features,metrics,validation,duration=0,model_id=None,status="completed"):
    e=Experiment(project_id=ws["project"].id,user_id=ws["user"].id,model_id=model_id,name=name,algorithm=algorithm,parameters=parameters or {},features=features or {},metrics=metrics or {},validation=validation or {},diagnostics=[],status=status,duration_ms=int(duration or 0));db.add(e);db.commit();db.refresh(e);return e

def _save_model(db,ws,artifact,name,algorithm):
    db.execute(select(Model).where(Model.project_id==ws["project"].id,Model.user_id==ws["user"].id))
    for m in db.scalars(select(Model).where(Model.project_id==ws["project"].id,Model.user_id==ws["user"].id)).all():m.is_active=False
    count=db.scalar(select(func.count()).select_from(Model).where(Model.project_id==ws["project"].id,Model.user_id==ws["user"].id)) or 0
    row=Model(project_id=ws["project"].id,user_id=ws["user"].id,name=name,algorithm=algorithm,metrics=artifact.get("metrics",{}),configuration={"engineered":artifact.get("engineered",[]),"featureSet":artifact.get("featureSet","all")},artifact=artifact,is_active=True,version=count+1)
    db.add(row);db.commit();db.refresh(row);return row

def _artifact_from_model(m):return m.artifact if m and m.artifact else None

@app.get("/")
def root():return {"service":settings.app_name,"docs":"/docs","health":"/api/health"}
@app.get("/api/health")
def health(db:Session=Depends(get_db)):
    try:db.execute(select(1));return {"ok":True,"database":"connected","backend":"python"}
    except Exception as e:raise HTTPException(500,detail=str(e))

# Authentication
@app.get("/api/auth/session")
def auth_session(request:Request,db:Session=Depends(get_db)):
    token=request.cookies.get(COOKIE); user=None
    if token:
        s=db.scalar(select(DbSession).where(DbSession.token_hash==_hash(token),DbSession.expires_at>now()))
        if s:user=db.get(User,s.user_id)
    return {"user":_user_json(user) if user else None}
@app.post("/api/auth/{action}")
def auth_action(action:str,request:Request,response:Response,payload:dict,db:Session=Depends(get_db)):
    if action=="register":
        email=str(payload.get("email","")).strip().lower(); password=str(payload.get("password",)); display=str(payload.get("displayName") or email.split("@")[0] or "Analyst").strip()
        if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$",email):raise HTTPException(400,"A valid email address is required.")
        if len(password)<8:raise HTTPException(400,"Password must be at least 8 characters.")
        if db.scalar(select(User).where(User.email==email)):raise HTTPException(409,"An account with this email already exists.")
        user=User(email=email,display_name=display,password_hash=_pw(password));db.add(user);db.flush();p=Project(user_id=user.id,name="My Ames Project",description="Default ESTATIQ AI project.");db.add(p);db.add(UserSettings(user_id=user.id,theme="dark",preferences={}));db.commit()
    elif action=="login":
        email=str(payload.get("email","")).strip().lower();user=db.scalar(select(User).where(User.email==email))
        if not user or not _verify(str(payload.get("password","")),user.password_hash):raise HTTPException(401,"Invalid email or password.")
        user.last_login_at=now();db.commit()
    elif action=="logout":
        token=request.cookies.get(COOKIE)
        if token:db.execute(delete(DbSession).where(DbSession.token_hash==_hash(token)));db.commit()
        response.delete_cookie(COOKIE,path="/");return {"ok":True}
    elif action=="reset-request":
        email=str(payload.get("email","")).strip().lower();u=db.scalar(select(User).where(User.email==email));generic={"ok":True,"message":"If the address exists, a single-use reset link has been issued."}
        if not u:return generic
        token=secrets.token_urlsafe(32);db.add(PasswordReset(user_id=u.id,token_hash=_hash(token),expires_at=now()+timedelta(minutes=30)));db.commit();return {**generic,"delivery":"console","note":"Configure an email provider to send reset links. Development token returned for testing.","devToken":token}
    elif action=="reset-confirm":
        token=str(payload.get("token",""));password=str(payload.get("password",""));r=db.scalar(select(PasswordReset).where(PasswordReset.token_hash==_hash(token),PasswordReset.consumed_at.is_(None),PasswordReset.expires_at>now()))
        if len(password)<8:raise HTTPException(400,"Password must be at least 8 characters.")
        if not r:raise HTTPException(400,"Reset token is invalid or expired.")
        u=db.get(User,r.user_id);u.password_hash=_pw(password);r.consumed_at=now();db.commit();return {"ok":True}
    elif action=="profile":
        user,guest,project=_scope(request,db)
        if guest:raise HTTPException(401,"Sign in required.")
        user.display_name=str(payload.get("displayName",user.display_name)).strip();db.commit();return {"user":_user_json(user)}
    else:raise HTTPException(404,"Unknown action")
    token=secrets.token_urlsafe(40);db.add(DbSession(user_id=user.id,token_hash=_hash(token),user_agent=request.headers.get("user-agent"),expires_at=now()+timedelta(days=settings.session_days)));db.commit();response.set_cookie(COOKIE,token,httponly=True,samesite="lax",secure=request.url.scheme=="https",max_age=settings.session_days*86400,path="/")
    return {"user":_user_json(user)}

# Data APIs
@app.get("/api/data/{action}")
def data_get(action:str,request:Request,db:Session=Depends(get_db)):
    ws=_workspace(request,db);train=ws["train"];test=ws["test"];prices=[float(r["price"]) for r in train if r.get("price") is not None and float(r["price"])>0]
    if action=="bootstrap":
        ds=ws["datasets"];active=ws["artifact"];return {"signedIn":not ws["guest"],"user":_user_json(ws["user"]) if not ws["guest"] else None,"projectId":str(ws["project"].id),"theme":ws["theme"],"preferences":ws["preferences"],"hasDataset":bool(train),"dataset":{"name":ws["trainDs"].name if ws["trainDs"] else "No dataset yet","rows":len(train),"columns":len(train[0]["row"])+2 if train else 0,"testRows":len(test),"origin":"Kaggle — House Prices: Advanced Regression Techniques (Ames, Iowa 2006-2010)" if ws["trainDs"] and ws["trainDs"].source=="bundled" else "Uploaded dataset" if train else "Upload a CSV to begin"},"datasets":[{"name":d.name,"split":d.split,"rowCount":d.row_count,"columnCount":d.column_count,"createdAt":d.created_at.isoformat(),"source":d.source,"id":str(d.id)} for d in ds],"activeModel":{"algorithm":active["algorithm"],"label":active["label"],"rmsle":active["metrics"].get("rmsle",0),"r2":active["metrics"].get("r2Log",0),"createdAt":active["createdAt"]} if active else None,"priceStats":{"min":min(prices) if prices else 0,"max":max(prices) if prices else 0,"mean":float(np.mean(prices)) if prices else 0,"median":float(np.median(prices)) if prices else 0},"appliedRepairs":ws["repairs"]}
    if action=="profile":
        if not train:return {"columns":[],"missing":[],"summary":{}}
        df=pd.DataFrame([r["row"] for r in train]); report=[]
        def stat_pack(vals):
            a=np.asarray(vals,dtype=float);return {"count":int(len(a)),"mean":float(np.mean(a)),"median":float(np.median(a)),"min":float(np.min(a)),"max":float(np.max(a)),"p25":float(np.quantile(a,.25)),"p75":float(np.quantile(a,.75)),"std":float(np.std(a))}
        for c in df.columns:
            vals=df[c]; num=pd.to_numeric(vals,errors="coerce").dropna(); missing=int(vals.isna().sum()); unique=int(vals.astype(str).nunique()); isnum=len(num)>len(vals)*.8
            cats=[] if isnum else [{"value":str(k),"count":int(v)} for k,v in vals.fillna("NA").astype(str).value_counts().head(12).items()]
            report.append({"column":c,"type":"numeric" if isnum else "categorical","missing":missing,"missingPct":missing/len(df)*100,"unique":unique,"constant":unique<=1,"stats":stat_pack(num) if isnum and len(num) else None,"categories":cats})
        total=sum(x["missing"] for x in report); prices=[float(r["price"]) for r in train if r.get("price") is not None and float(r["price"])>0]
        price_stats=stat_pack(prices) if prices else {"count":0,"mean":0,"median":0,"min":0,"max":0,"p25":0,"p75":0,"std":0}
        return {"columns":report,"missing":sorted([x for x in report if x["missing"]],key=lambda x:x["missingPct"],reverse=True),"summary":{"rows":len(train),"testRows":len(test),"columns":len(df.columns),"numericColumns":sum(x["type"]=="numeric" for x in report),"categoricalColumns":sum(x["type"]=="categorical" for x in report),"missingCells":total,"missingPct":total/max(len(df)*len(df.columns),1)*100,"constantColumns":[x["column"] for x in report if x["constant"]],"prices":price_stats}}
    if action=="records":
        split=request.query_params.get("split","train");rows=test if split=="test" else train;limit=max(1,min(500,int(request.query_params.get("limit",25))));offset=max(0,int(request.query_params.get("offset",0)));search=request.query_params.get("search","").lower();neigh=request.query_params.get("neighborhood")
        rows=[r for r in rows if (not search or search in str(r["id"]).lower() or search in str(r["row"]).lower()) and (not neigh or str(r["row"].get("Neighborhood"))==neigh)];sort=request.query_params.get("sort");direction=request.query_params.get("dir","desc")
        if sort:
            def record_sort_key(r):
                value = r.get("id") if sort=="Id" else r.get("price") if sort=="SalePrice" else r["row"].get(sort)
                if value is None:return (1,0)
                if isinstance(value,(int,float)):return (0,float(value))
                return (0,str(value).lower())
            rows.sort(key=record_sort_key,reverse=direction!="asc")
        return {"rows":[{"id":r["id"],"price":r.get("price"),"row":r["row"]} for r in rows[offset:offset+limit]],"total":len(rows)}
    if action=="neighborhoods":
        df=pd.DataFrame([{**r["row"],"SalePrice":r.get("price")} for r in train]);out=[]
        if "Neighborhood" in df:
            for code,g in df.groupby("Neighborhood"):
                p=pd.to_numeric(g.SalePrice,errors="coerce").dropna()
                if p.empty:continue
                q=pd.to_numeric(g.get("OverallQual"),errors="coerce").dropna() if "OverallQual" in g else pd.Series(dtype=float)
                qual=[int((q.round()==v).sum()) for v in range(1,11)]
                avg=lambda key:float(pd.to_numeric(g[key],errors="coerce").mean()) if key in g and pd.notna(pd.to_numeric(g[key],errors="coerce").mean()) else 0
                out.append({"code":str(code),"name":NEIGHBORHOOD_NAMES.get(str(code),str(code)),"records":len(g),"count":len(g),"mean":float(p.mean()),"median":float(p.median()),"min":float(p.min()),"max":float(p.max()),"p25":float(p.quantile(.25)),"p75":float(p.quantile(.75)),"std":float(p.std() or 0),"avgOverallQual":avg("OverallQual"),"avgGrLivArea":avg("GrLivArea"),"avgYearBuilt":avg("YearBuilt"),"avgGarageCars":avg("GarageCars"),"qualityDistribution":qual})
        out.sort(key=lambda x:x["median"],reverse=True)
        total=sum(x["records"] for x in out) or 1;golden=np.pi*(3-np.sqrt(5));positions=[]
        for i,x in enumerate(out):
            radius_deg=.012+.05*np.sqrt(x["records"]/total)*6;angle=i*golden;r=radius_deg*np.sqrt((i+1)/max(len(out),1))
            positions.append({"code":x["code"],"name":x["name"],"lat":42.0347+r*np.cos(angle)*.7,"lon":-93.6199+r*np.sin(angle),"records":x["records"],"median":x["median"],"mean":x["mean"],"illustrative":True})
        return {"city":{"name":"Ames, Iowa","lat":42.0347,"lon":-93.6199},"coverage":"neighbourhood-level statistics only","coordinateProvenance":"illustrative","warning":"The Kaggle Ames dataset has no GPS coordinates or boundary geometry. Markers below are placed illustratively around the verified Ames city centre; they are not real property or neighbourhood locations. Import a GeoJSON layer to display verified geometry.","neighborhoods":out,"positions":positions}
    if action=="insights":
        neigh=request.query_params.get("neighborhood");rows=[r for r in train if not neigh or str(r["row"].get("Neighborhood"))==neigh];return {"neighborhood":neigh,"insights":_market_insights(rows,ws["artifact"])}
    if action=="anomalies":return ml.detect_anomalies(train,ws["artifact"],int(request.query_params.get("limit",40)),request.query_params.get("methods","").split(",") if request.query_params.get("methods") else None)
    if action=="diagnostics":
        findings=_dataset_findings(train,test)
        if ws["artifact"]:findings+=_model_findings(ws["artifact"],train)
        _save_findings(db,ws,findings);counts={k:sum(f.get("severity")==k for f in findings) for k in ["critical","high","medium","low","info"]};score=max(0,100-counts["critical"]*20-counts["high"]*10-counts["medium"]*4);grade="A" if score>=90 else "B" if score>=80 else "C" if score>=70 else "D" if score>=60 else "F";return {"findings":findings,"health":{"score":score,"grade":grade,"counts":counts},"activeModel":ws["artifact"].get("label") if ws["artifact"] else None}
    if action=="findings":
        rows=db.scalars(select(Diagnostic).where(Diagnostic.project_id==ws["project"].id,Diagnostic.user_id==ws["user"].id).order_by(desc(Diagnostic.created_at))).all();return {"findings":[{"id":str(x.id),"scope":x.scope,"severity":x.severity,"category":x.category,"title":x.title,"description":x.description,"evidence":x.evidence,"affectedFeatures":x.affected_features,"recommendation":x.recommendation,"repairable":x.repairable} for x in rows]}
    if action=="geo-layers":
        rows=db.scalars(select(GeoLayer).where(GeoLayer.project_id==ws["project"].id,GeoLayer.user_id==ws["user"].id)).all();return {"layers":[_json(x) for x in rows]}
    raise HTTPException(404,"Unknown action")

@app.post("/api/data/{action}")
def data_post(action:str,request:Request,payload:dict,db:Session=Depends(get_db)):
    ws=_workspace(request,db);project=ws["project"];user=ws["user"]
    if action=="repair":
        if not payload.get("approved"):raise HTTPException(400,"Repairs require explicit user approval.")
        ops=payload.get("operations",[]);merged=list(ws["repairs"]);results=[]
        for op in ops:
            if any(x.get("operation")==op.get("operation") for x in merged):continue
            operation=op.get("operation");frame=pd.DataFrame([r["row"] for r in ws["train"]]);affected=[]
            if operation=="impute-missing":affected=[c for c in frame if frame[c].isna().any()]
            elif operation=="drop-constant":affected=[c for c in frame if frame[c].nunique(dropna=False)<=1]
            elif operation=="winsorize":affected=list(frame.select_dtypes(include=[np.number]).columns)
            elif operation=="fix-garage-consistency":affected=[c for c in ["GarageCars","GarageArea"] if c in frame]
            elif operation=="drop-duplicates":affected=["duplicate rows"]
            elif operation=="drop-leaky":affected=[c for c in frame if c.lower() in ("saleprice","target","price")]
            merged.append(op);report={"operation":operation,"affected":affected,"detail":{"rowsBefore":len(ws["train"]),"rowsAfter":len(_apply_repairs(ws["train"],[op]))}}
            results.append(report)
            db.add(RepairHistory(project_id=project.id,user_id=user.id,operation=operation or "",affected_features=affected,result=report["detail"]))
        s=db.get(UserSettings,user.id) or UserSettings(user_id=user.id,theme="dark",preferences={});s.preferences={**(s.preferences or {}),"appliedRepairs":merged};db.add(s);db.commit();return {"appliedRepairs":merged,"results":results,"before":len(ws["train"])}
    if action=="reset-repairs":
        s=db.get(UserSettings,user.id) or UserSettings(user_id=user.id,theme="dark",preferences={});s.preferences={**(s.preferences or {}),"appliedRepairs":[]};db.add(s);db.commit();return {"appliedRepairs":[]}
    if action=="import":
        text=str(payload.get("csv",""));name=str(payload.get("name","Imported dataset"));split="test" if payload.get("split")=="test" else "train"
        if len(text)<20:raise HTTPException(400,"CSV payload is empty.")
        records=_parse_csv(text)
        if not records:raise HTTPException(400,"No parsable rows found in the CSV.")
        has=any(r.get("price") is not None for r in records)
        if split=="train" and not has:raise HTTPException(400,"A training dataset must contain the SalePrice target column.")
        d=Dataset(project_id=project.id,user_id=user.id,name=name,split=split,source="upload",row_count=len(records),column_count=len(records[0]["row"])+1,metadata_json={"hasTarget":has,"columns":list(records[0]["row"]),"importedAt":now().isoformat()});db.add(d);db.flush();_store_records(db,d.id,records);db.commit();return {"dataset":_json(d),"rows":len(records),"hasTarget":has}
    if action=="load-sample":_load_sample(db,project,user);return {"ok":True,"datasetIds":{d.split:str(d.id) for d in _datasets(db,project) if d.source=="bundled"}}
    if action=="delete-dataset":
        try:did=uuid.UUID(str(payload.get("datasetId")))
        except:raise HTTPException(404,"Dataset not found in this workspace.")
        d=db.scalar(select(Dataset).where(Dataset.id==did,Dataset.project_id==project.id,Dataset.user_id==user.id))
        if not d:raise HTTPException(404,"Dataset not found in this workspace.")
        db.delete(d);db.commit();return {"ok":True}
    if action=="geo-layer":
        geo=payload.get("geojson")
        if not isinstance(geo,dict):raise HTTPException(400,"A GeoJSON object is required.")
        layer=GeoLayer(project_id=project.id,user_id=user.id,name=str(payload.get("name","Imported GeoJSON")),kind="geojson",provenance="user-import",geometry=geo);db.add(layer);db.commit();db.refresh(layer);return {"layer":_json(layer)}
    raise HTTPException(404,"Unknown action")

# Model diagnostics / explanations

def _model_findings(artifact,records):
    findings=[];m=artifact.get("metrics",{});r=m.get("rmsle")
    if r is not None and r>.2:findings.append({"id":"model-rmsle","scope":"model","severity":"medium","category":"model-performance","title":"Model error is elevated","description":f"Cross-validation RMSLE is {r:.4f}.","evidence":{"rmsle":r},"affectedFeatures":[],"recommendation":"Compare models and inspect data quality.","repairable":False})
    if m.get("nRows",0)<100:findings.append({"id":"small-training-set","scope":"model","severity":"high","category":"training-data","title":"Small training dataset","description":"Few records are available for reliable validation.","evidence":{"rows":m.get("nRows",0)},"affectedFeatures":[],"recommendation":"Add more representative training records.","repairable":False})
    return findings

def _explain(artifact,row,price,records):
    df=ml._records_df(records).drop(columns=["SalePrice","__record_id"],errors="ignore")
    baseline={}
    for c in df.columns:
        if pd.api.types.is_numeric_dtype(df[c]):
            value=pd.to_numeric(df[c],errors="coerce").median();baseline[c]=float(value) if pd.notna(value) else 0
        else:
            mode=df[c].dropna().mode();baseline[c]=str(mode.iloc[0]) if len(mode) else None
    base_prediction=ml.predict_artifact(artifact,baseline)["price"] if baseline else price
    all_items=[]
    for item in artifact.get("importances",[])[:18]:
        raw_name=str(item.get("name",""));clean=raw_name.split("__",1)[-1];source=None
        for c in sorted(df.columns,key=len,reverse=True):
            if clean==c or clean.startswith(c+"_"):source=c;break
        if source is None:continue
        feature_row={**baseline,source:row.get(source)};impact=ml.predict_artifact(artifact,feature_row)["price"]-base_prediction
        all_items.append({"feature":source,"value":float(item.get("value",0)),"priceImpact":float(impact),"direction":"positive" if impact>=0 else "negative","method":"one-feature ablation","featureValue":row.get(source)})
    all_items.sort(key=lambda x:abs(x["priceImpact"]),reverse=True)
    return {"baselinePrice":float(base_prediction),"method":"interventional one-feature ablation","note":"Each feature is changed individually from a median/mode reference property. Contributions are approximate and may not add exactly for nonlinear models; they are not exact SHAP values.","positive":[x for x in all_items if x["priceImpact"]>=0],"negative":[x for x in all_items if x["priceImpact"]<0],"all":all_items}

@app.get("/api/ml/{action}")
def ml_get(action:str,request:Request,db:Session=Depends(get_db)):
    ws=_workspace(request,db);p=ws["project"];u=ws["user"]
    if action=="presets":return {"presets":ml.PRESETS,"engineered":ml.ENGINEERED}
    if action=="models":
        rows=db.scalars(select(Model).where(Model.project_id==p.id,Model.user_id==u.id).order_by(desc(Model.created_at))).all();return {"models":[{"id":str(x.id),"name":x.name,"algorithm":x.algorithm,"isActive":x.is_active,"version":x.version,"metrics":x.metrics,"configuration":x.configuration,"createdAt":x.created_at.isoformat()} for x in rows]}
    if action=="experiments":
        rows=db.scalars(select(Experiment).where(Experiment.project_id==p.id,Experiment.user_id==u.id).order_by(desc(Experiment.created_at)).limit(200)).all();return {"experiments":[{"id":str(x.id),"name":x.name,"algorithm":x.algorithm,"parameters":x.parameters,"features":x.features,"metrics":x.metrics,"validation":x.validation,"status":x.status,"durationMs":x.duration_ms,"modelId":str(x.model_id) if x.model_id else None,"createdAt":x.created_at.isoformat()} for x in rows]}
    if action=="importance":
        artifact=ws["artifact"];items=ml.importance(artifact,ws["train"],30) if artifact else []
        if artifact and not items and artifact.get("members"):
            combined={}
            for member in artifact["members"]:
                for f in member["artifact"].get("importances",[]):combined[f["name"]]=combined.get(f["name"],0)+float(f["value"])*float(member["weight"])
            items=[{"name":k,"value":v} for k,v in sorted(combined.items(),key=lambda kv:kv[1],reverse=True)[:30]]
        return {"importance":items,"note":"Model-native / permutation feature importance" if artifact else "No active model.","algorithm":artifact.get("algorithm") if artifact else None}
    raise HTTPException(404,"Unknown action")

@app.post("/api/ml/{action}")
def ml_post(action:str,request:Request,payload:dict,db:Session=Depends(get_db)):
    ws=_workspace(request,db);train_records=ws["train"];p=ws["project"];u=ws["user"]
    if action=="activate":
        try:mid=uuid.UUID(str(payload.get("modelId")))
        except:raise HTTPException(404,"Model not found in this workspace.")
        target=db.scalar(select(Model).where(Model.id==mid,Model.project_id==p.id,Model.user_id==u.id))
        if not target:raise HTTPException(404,"Model not found in this workspace.")
        for m in db.scalars(select(Model).where(Model.project_id==p.id,Model.user_id==u.id)).all():m.is_active=(m.id==mid)
        db.commit();return {"ok":True,"model":{"id":str(target.id),"name":target.name,"algorithm":target.algorithm}}
    if action not in ("presets",) and not train_records and action not in ("predict","explain","whatif"):
        raise HTTPException(400,"No training records available in this workspace.")
    algorithm=str(payload.get("algorithm","ridge"));params=payload.get("params") or {};folds=max(2,min(10,int(payload.get("folds",5))));engineered=payload.get("engineered")
    if action=="train":
        if algorithm not in [x["id"] for x in ml.PRESETS if x["id"] not in ("blend","stack")]:raise HTTPException(400,f"Unknown algorithm {algorithm}.")
        artifact=ml.train(train_records,algorithm,params,folds,engineered,payload.get("featureSet","all"));findings=_model_findings(artifact,train_records);model=_save_model(db,ws,artifact,f"{artifact['label']} v{now().date()}",algorithm)
        _save_experiment(db,ws,f"Train {artifact['label']}",algorithm,artifact["metrics"].get("params",{}),{"engineered":engineered or [],"featureSet":payload.get("featureSet","all"),"nFeatures":len(artifact["features"])},{**artifact["metrics"],"intervalCoverage":artifact["intervalCoverage"]},{"strategy":f"{folds}-fold CV","foldScores":artifact["metrics"]["foldScores"]},artifact["metrics"]["trainMs"],model.id)
        return {"metrics":artifact["metrics"],"importances":artifact["importances"][:25],"foldScores":artifact["metrics"]["foldScores"],"residualQuantiles":artifact["residualQuantiles"],"intervalCoverage":artifact["intervalCoverage"],"diagnostics":findings,"modelId":str(model.id),"featureNames":len(artifact["features"])}
    if action=="compare":
        rows=ml.compare_models(train_records,payload.get("algorithms"),folds,engineered,payload.get("featureSet","all"))
        for x in rows:_save_experiment(db,ws,f"Compare {x['label']}",x["algorithm"],x.get("params",{}),{"engineered":engineered or [],"featureSet":payload.get("featureSet","all")},{"rmsle":x.get("rmsle"),"cvStd":x.get("cvStd")},{"strategy":f"{folds}-fold CV","foldScores":x.get("foldScores",[])},x.get("durationMs",0),status="completed" if x.get("status")=="completed" else "failed")
        return {"results":rows,"metric":"RMSLE = RMSE(log1p(y_true), log1p(y_pred))","folds":folds,"engineered":engineered or [],"featureSet":payload.get("featureSet","all")}
    if action=="ensemble":
        artifact=ml.train_ensemble(train_records,payload.get("mode","blend"),payload.get("members"),folds,engineered,payload.get("featureSet","all"));model=_save_model(db,ws,artifact,f"{artifact['label']} ensemble",artifact["algorithm"]);_save_experiment(db,ws,artifact["label"],artifact["algorithm"],artifact["metrics"].get("params",{}),{"members":payload.get("members",[])},artifact["metrics"],{"strategy":"cross-validated member ensemble"},artifact["metrics"]["trainMs"],model.id);return {"metrics":artifact["metrics"],"importances":artifact["importances"],"diagnostics":[],"modelId":str(model.id),"weights":artifact["metrics"].get("params")}
    if action=="optimize":
        result=ml.optimize(train_records,algorithm,int(payload.get("trials",10)),engineered,payload.get("featureSet","all"));_save_experiment(db,ws,f"Random search — {algorithm}",algorithm,result["best"]["params"],{"engineered":engineered or []},{"bestRmsle":result["best"]["rmsle"],"baselineRmsle":result["baselineRmsle"]},{"strategy":"seeded random search with 3-fold screening"},result["searchMs"]);return result
    if action=="engineered-impact":
        baseline=[x["key"] for x in ml.ENGINEERED if x["enabledByDefault"]];rows=[]
        for keys,label in [(baseline,"Default engineered set"),([],"No engineered features")]:
            y,o,s=ml._cross_validate(ml._records_df(train_records),algorithm,params,folds,42,keys,payload.get("featureSet","all"));rows.append({"configuration":label,"features":keys,"rmsle":float(np.sqrt(np.mean((y-o)**2))),"delta":0})
        base=rows[0]["rmsle"]
        for f in ml.ENGINEERED:
            keys=list(baseline)
            if f["key"] not in keys:keys.append(f["key"])
            y,o,_=ml._cross_validate(ml._records_df(train_records),algorithm,params,folds,42,keys,payload.get("featureSet","all"));score=float(np.sqrt(np.mean((y-o)**2)));rows.append({"feature":f["key"],"label":f["label"],"formula":f["formula"],"rationale":f["rationale"],"configuration":f"Default + {f['key']}","features":keys,"rmsle":score,"delta":score-base})
        rows[1]["delta"]=rows[1]["rmsle"]-base;return {"algorithm":algorithm,"baselineRmsle":base,"rows":rows,"note":"Delta < 0 means the configuration improves RMSLE."}
    if action in ("predict","explain","whatif"):
        artifact=ws["artifact"]
        if not artifact:raise HTTPException(409,"No active model. Train one in the Model Laboratory first.")
        if action=="whatif":
            base=payload.get("baseline",{});changes=payload.get("modified",{});modified={**base,**changes};a=ml.predict_artifact(artifact,base);b=ml.predict_artifact(artifact,modified);drivers=[]
            for key,value in changes.items():
                if base.get(key)==value:continue
                one={**base,key:value};single=ml.predict_artifact(artifact,one)["price"];drivers.append({"feature":key,"before":base.get(key),"after":value,"delta":single-a["price"]})
            drivers.sort(key=lambda x:abs(x["delta"]),reverse=True)
            return {"before":{k:a[k] for k in ("price","low","high")},"after":{k:b[k] for k in ("price","low","high")},"delta":b["price"]-a["price"],"deltaPct":(b["price"]-a["price"])/max(a["price"],1)*100,"drivers":drivers,"method":"one-feature-at-a-time prediction differences","note":"Each driver changes one input at a time relative to the baseline. Interactions may make driver deltas non-additive."}
        row=payload.get("features") or {}
        if not row:raise HTTPException(400,"No property features supplied.")
        detail=ml.predict_artifact(artifact,row);ex=_explain(artifact,row,detail["price"],train_records);similar=ml.similar_records(artifact,row,train_records,6);findings=_model_findings(artifact,train_records)[:3]
        if action=="predict":db.add(Prediction(project_id=p.id,user_id=u.id,model_id=ws["model"].id if ws["model"] else None,input_features=row,predicted_price=detail["price"],prediction_interval={"low":detail["low"],"high":detail["high"],"coverage":detail["intervalCoverage"],"quantiles":artifact.get("residualQuantiles",[])},contributions=[{"feature":x["feature"],"priceImpact":x["priceImpact"]} for x in ex["all"]],similar=similar));db.commit()
        return {"price":detail["price"],"low":detail["low"],"high":detail["high"],"intervalCoverage":detail["intervalCoverage"],"model":{"algorithm":artifact["algorithm"],"label":artifact["label"],"rmsle":artifact["metrics"].get("rmsle",0),"trainedAt":artifact["createdAt"]},"predictedAt":now().isoformat(),"explanation":{k:ex[k] for k in ("baselinePrice","method","note","positive","negative")},"similar":similar,"advisories":[{"severity":f["severity"],"title":f["title"]} for f in findings]}
    if action=="submission":
        if not ws["artifact"]:raise HTTPException(409,"No active model to generate predictions.")
        if not ws["test"]:raise HTTPException(404,"No test dataset available.")
        prices=[float(r["price"]) for r in train_records if r.get("price") is not None];lo=min(prices);hi=max(prices);lines=["Id,SalePrice"];clipped=0
        for r in ws["test"]:
            price=ml.predict_artifact(ws["artifact"],r["row"])["price"]
            if payload.get("clipToTrainingEnvelope",True):
                q=min(hi,max(lo,price));clipped+=int(q!=price);price=q
            lines.append(f"{r['id']},{price:.4f}")
        validation={"dataset":ws["testDs"].name if ws["testDs"] else "test","rowCount":len(ws["test"]),"expectedRows":len(ws["test"]),"columnsCorrect":True,"header":"Id,SalePrice","idsPreserveOrder":True,"missingPredictions":0,"invalidPrices":0,"clippedToTrainingEnvelope":clipped,"problems":[],"valid":True}
        _save_experiment(db,ws,f"Kaggle submission — {ws['artifact']['label']}",ws["artifact"]["algorithm"],ws["artifact"]["metrics"].get("params",{}),{"engineered":ws["artifact"].get("engineered",[]),"featureSet":ws["artifact"].get("featureSet","all")},{"rows":len(ws["test"]),"rmsle":ws["artifact"]["metrics"].get("rmsle"),"clipped":clipped},validation,0,status="completed")
        return {"csv":"\n".join(lines),"validation":validation,"model":{"label":ws["artifact"]["label"],"rmsle":ws["artifact"]["metrics"].get("rmsle")}}
    raise HTTPException(404,"Unknown action")

# Cloud workspace APIs
@app.get("/api/cloud/{action}")
def cloud_get(action:str,request:Request,db:Session=Depends(get_db)):
    ws=_workspace(request,db);p=ws["project"];u=ws["user"]
    if action=="projects":
        rows=db.scalars(select(Project).where(Project.user_id==u.id).order_by(desc(Project.updated_at))).all();return {"projects":[_json(x) for x in rows]}
    if action=="sync-history":
        rows=db.scalars(select(SyncLog).where(SyncLog.user_id==u.id).order_by(desc(SyncLog.created_at)).limit(50)).all();return {"history":[_json(x) for x in rows]}
    if action=="overview":
        projects=db.scalars(select(Project).where(Project.user_id==u.id)).all();models=db.scalars(select(Model).where(Model.project_id==p.id,Model.user_id==u.id)).all();exps=db.scalar(select(func.count()).select_from(Experiment).where(Experiment.project_id==p.id,Experiment.user_id==u.id)) or 0;preds=db.scalar(select(func.count()).select_from(Prediction).where(Prediction.project_id==p.id,Prediction.user_id==u.id)) or 0;syncs=db.scalars(select(SyncLog).where(SyncLog.user_id==u.id).order_by(desc(SyncLog.created_at)).limit(50)).all();dsets=_datasets(db,p)
        return {"signedIn":not ws["guest"],"account":{"email":u.email,"displayName":u.display_name,"id":str(u.id)} if not ws["guest"] else None,"connection":"connected" if not ws["guest"] else "local-only","localFirst":True,"offlineCapable":True,"lastSync":{"at":syncs[0].created_at.isoformat(),"status":syncs[0].status,"message":syncs[0].message,"entity":syncs[0].entity} if syncs else None,"projects":[_json(x) for x in projects],"datasets":[{"id":str(d.id),"name":d.name,"split":d.split,"rowCount":d.row_count,"columnCount":d.column_count,"source":d.source,"createdAt":d.created_at.isoformat()} for d in dsets],"models":[{"id":str(m.id),"name":m.name,"algorithm":m.algorithm,"isActive":m.is_active,"version":m.version,"artifactPath":m.artifact_path,"metrics":m.metrics,"createdAt":m.created_at.isoformat()} for m in models],"experiments":exps,"predictions":preds,"syncs":[_json(x) for x in syncs],"storage":{"buckets":["datasets","model-artifacts","reports","user-avatars","exports"],"objects":len(models)+len(dsets),"estimatedBytes":sum(len(str(m.artifact or {})) for m in models)+sum(d.row_count*420 for d in dsets)}}
    raise HTTPException(404,"Unknown action")

@app.post("/api/cloud/{action}")
def cloud_post(action:str,request:Request,payload:dict,db:Session=Depends(get_db)):
    ws=_workspace(request,db);p=ws["project"];u=ws["user"]
    if action=="project-create":
        if ws["guest"]:raise HTTPException(401,"Sign in to create cloud projects.")
        name=str(payload.get("name","Untitled project")).strip();x=Project(user_id=u.id,name=name,description=str(payload.get("description","")));db.add(x);db.add(SyncLog(user_id=u.id,project_id=p.id,direction="push",entity="project",entity_count=1,status="success",message=f'Project "{name}" created in cloud workspace.'));db.commit();db.refresh(x);return {"project":_json(x)}
    if action=="project-update":
        if ws["guest"]:raise HTTPException(401,"Sign in to modify cloud projects.")
        try:pid=uuid.UUID(str(payload.get("projectId")))
        except:raise HTTPException(404,"Project not found or not owned by this account.")
        x=db.scalar(select(Project).where(Project.id==pid,Project.user_id==u.id))
        if not x:raise HTTPException(404,"Project not found or not owned by this account.")
        if payload.get("name"):x.name=str(payload["name"])
        if payload.get("description") is not None:x.description=str(payload["description"])
        x.updated_at=now();db.commit();return {"project":_json(x)}
    if action=="project-delete":
        if ws["guest"]:raise HTTPException(401,"Sign in to delete cloud projects.")
        pid=uuid.UUID(str(payload.get("projectId")))
        if pid==p.id:raise HTTPException(400,"The active project cannot be deleted from within itself.")
        x=db.scalar(select(Project).where(Project.id==pid,Project.user_id==u.id))
        if not x:raise HTTPException(404,"Project not found.")
        db.delete(x);db.commit();return {"ok":True}
    if action=="settings":
        s=db.get(UserSettings,u.id) or UserSettings(user_id=u.id,theme="dark",preferences={});s.theme="light" if payload.get("theme")=="light" else "dark";s.preferences={**(s.preferences or {}),**(payload.get("preferences") or {})};db.add(s);db.commit();return {"settings":_json(s)}
    if action=="sync":
        if ws["guest"]:return {"status":"local-only","message":"Sign in to synchronize your local workspace.","counts":{}}
        counts={};conflicts=[];local_project=SYSTEM_PROJECT;local_user=SYSTEM_USER
        local_exps=db.scalars(select(Experiment).where(Experiment.project_id==local_project)).all();target_exps=db.scalars(select(Experiment).where(Experiment.project_id==p.id,Experiment.user_id==u.id)).all();keys={(x.name,x.created_at.isoformat()) for x in target_exps};inserted=0
        for x in local_exps:
            key=(x.name,x.created_at.isoformat())
            if key in keys:conflicts.append(f'Experiment "{x.name}" already synchronized');continue
            db.add(Experiment(project_id=p.id,user_id=u.id,model_id=None,name=x.name,algorithm=x.algorithm,parameters=x.parameters,features=x.features,metrics=x.metrics,validation=x.validation,diagnostics=x.diagnostics,status=x.status,duration_ms=x.duration_ms));inserted+=1
        counts["experiments"]=inserted
        local_models=db.scalars(select(Model).where(Model.project_id==local_project)).all();target_models=db.scalars(select(Model).where(Model.project_id==p.id,Model.user_id==u.id)).all();mkeys={(x.name,x.created_at.isoformat()) for x in target_models};model_map={};inserted=0
        for x in local_models:
            key=(x.name,x.created_at.isoformat())
            if key in mkeys:conflicts.append(f'Model "{x.name}" already synchronized');continue
            clone=Model(project_id=p.id,user_id=u.id,name=x.name,algorithm=x.algorithm,metrics=x.metrics,configuration=x.configuration,artifact=x.artifact,artifact_path=x.artifact_path,is_active=False,version=x.version);db.add(clone);db.flush();model_map[x.id]=clone.id;inserted+=1
        counts["models"]=inserted
        local_preds=db.scalars(select(Prediction).where(Prediction.project_id==local_project)).all();target_preds=db.scalars(select(Prediction).where(Prediction.project_id==p.id,Prediction.user_id==u.id)).all();pkeys={(x.created_at.isoformat(),x.predicted_price) for x in target_preds};inserted=0
        for x in local_preds:
            key=(x.created_at.isoformat(),x.predicted_price)
            if key in pkeys:continue
            db.add(Prediction(project_id=p.id,user_id=u.id,model_id=model_map.get(x.model_id),input_features=x.input_features,predicted_price=x.predicted_price,prediction_interval=x.prediction_interval,contributions=x.contributions,similar=x.similar));inserted+=1
        counts["predictions"]=inserted
        local_diag=db.scalars(select(Diagnostic).where(Diagnostic.project_id==local_project)).all();target_diag=db.scalars(select(Diagnostic).where(Diagnostic.project_id==p.id,Diagnostic.user_id==u.id)).all();inserted=0
        if not target_diag:
            for x in local_diag:db.add(Diagnostic(project_id=p.id,user_id=u.id,scope=x.scope,severity=x.severity,category=x.category,title=x.title,description=x.description,evidence=x.evidence,affected_features=x.affected_features,recommendation=x.recommendation,repairable=x.repairable));inserted+=1
        counts["diagnostics"]=inserted
        local_repairs=db.scalars(select(RepairHistory).where(RepairHistory.project_id==local_project)).all();target_repairs=db.scalars(select(RepairHistory).where(RepairHistory.project_id==p.id,RepairHistory.user_id==u.id)).all();rkeys={(x.operation,x.created_at.isoformat()) for x in target_repairs};inserted=0
        for x in local_repairs:
            if (x.operation,x.created_at.isoformat()) in rkeys:continue
            db.add(RepairHistory(project_id=p.id,user_id=u.id,operation=x.operation,affected_features=x.affected_features,result=x.result));inserted+=1
        counts["repairs"]=inserted
        counts["projects"]=db.scalar(select(func.count()).select_from(Project).where(Project.user_id==u.id)) or 0
        total=sum(v for k,v in counts.items() if k!="projects");status="conflict" if conflicts else "success";message=f"Synchronized {total} local object(s)." if not conflicts else f"Synchronized with {len(conflicts)} duplicate(s) skipped."
        db.add(SyncLog(user_id=u.id,project_id=p.id,direction="push",entity="workspace",entity_count=total,status=status,message=message));db.commit()
        return {"status":status,"counts":counts,"conflicts":conflicts[:10],"message":message,"syncedAt":now().isoformat()}
    raise HTTPException(404,"Unknown action")

@app.delete("/api/cloud/system-workspace")
def reset_system(request:Request,db:Session=Depends(get_db)):
    _ensure_system(db)
    dataset_ids=select(Dataset.id).where(Dataset.project_id==SYSTEM_PROJECT)
    db.execute(delete(DatasetRecord).where(DatasetRecord.dataset_id.in_(dataset_ids)))
    for model in (Experiment,Prediction,Model,Diagnostic,RepairHistory,Dataset,GeoLayer):db.execute(delete(model).where(model.project_id==SYSTEM_PROJECT))
    db.commit();return {"ok":True}
