/**
 * ESTATIQ AI — Ames Housing domain metadata.
 *
 * Source dataset: Kaggle "House Prices: Advanced Regression Techniques"
 * (Dean De Cock, Ames, Iowa property sales 2006-2010). 1,460 training records,
 * 1,459 test records, 79 explanatory variables, target `SalePrice`.
 *
 * Everything in this module is derived from the shipped dataset files or from
 * publicly documented Ames geography. No coordinates, boundaries or prices are
 * invented anywhere in the platform.
 */

export type FeatureGroup =
  | "GENERAL"
  | "DIMENSIONS"
  | "ROOMS"
  | "CONSTRUCTION"
  | "GARAGE"
  | "OUTDOOR"
  | "BASEMENT"
  | "SITE"
  | "SALE";

export const FEATURE_GROUPS: FeatureGroup[] = [
  "GENERAL",
  "DIMENSIONS",
  "ROOMS",
  "CONSTRUCTION",
  "GARAGE",
  "OUTDOOR",
  "BASEMENT",
  "SITE",
  "SALE",
];

export interface ColumnMeta {
  key: string;
  label: string;
  group: FeatureGroup;
  kind: "numeric" | "ordinal" | "categorical";
  core: boolean; // shown in the Valuation Studio by default
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: string[];
  description?: string;
}

/** Quality scales shared by several Ames columns (data_description.txt). */
const QUALITY = ["NA", "Po", "Fa", "TA", "Gd", "Ex"];
const BSMT_FIN = ["NA", "Unf", "LwQ", "Rec", "BLQ", "ALQ", "GLQ"];

export const ORDINAL_SCALES: Record<string, string[]> = {
  ExterQual: QUALITY,
  ExterCond: QUALITY,
  KitchenQual: QUALITY,
  BsmtQual: QUALITY,
  BsmtCond: QUALITY,
  HeatingQC: QUALITY,
  FireplaceQu: QUALITY,
  GarageQual: QUALITY,
  GarageCond: QUALITY,
  PoolQC: QUALITY,
  BsmtExposure: ["NA", "No", "Mn", "Av", "Gd"],
  BsmtFinType1: BSMT_FIN,
  BsmtFinType2: BSMT_FIN,
  Functional: ["Sal", "Sev", "Maj2", "Maj1", "Mod", "Min2", "Min1", "Typ"],
  Fence: ["NA", "MnWw", "GdWo", "MnPrv", "GdPrv"],
  GarageFinish: ["NA", "Unf", "RFn", "Fin"],
  LotShape: ["IR3", "IR2", "IR1", "Reg"],
  LandSlope: ["Sev", "Mod", "Gtl"],
  PavedDrive: ["N", "P", "Y"],
  Street: ["Grvl", "Pave"],
  CentralAir: ["N", "Y"],
  LandContour: ["Low", "HLS", "Bnk", "Lvl"],
  Utilities: ["NoSeWa", "AllPub"],
};

/**
 * Ordinal scales where a missing value legitimately means "feature absent"
 * (no basement, no garage, no pool, no fence, no fireplace…). For every other
 * scale a missing value is *unknown*, not absent, and must fall back to the
 * training median level instead of collapsing to the worst category.
 */
export const ORDINAL_ABSENCE_IS_VALID = new Set([
  "BsmtQual",
  "BsmtCond",
  "BsmtExposure",
  "BsmtFinType1",
  "BsmtFinType2",
  "GarageFinish",
  "GarageQual",
  "GarageCond",
  "PoolQC",
  "FireplaceQu",
  "Fence",
]);

export function ordinalValue(column: string, raw: string | null | undefined): number {
  const scale = ORDINAL_SCALES[column];
  if (!scale) return 0;
  const v = raw === null || raw === undefined || raw === "" || raw === "NA" || raw === "NaN" ? "NA" : raw;
  const idx = scale.indexOf(v);
  return idx === -1 ? 0 : idx;
}

/** Columns treated as nominal categories (one-hot encoded). */
export const NOMINAL_COLUMNS = [
  "MSZoning",
  "Neighborhood",
  "LotConfig",
  "Condition1",
  "Condition2",
  "BldgType",
  "HouseStyle",
  "RoofStyle",
  "RoofMatl",
  "Exterior1st",
  "Exterior2nd",
  "MasVnrType",
  "Foundation",
  "Heating",
  "Electrical",
  "GarageType",
  "MiscFeature",
  "SaleType",
  "SaleCondition",
  "Alley",
  "PoolQC",
];

/** `MSSubClass` is a numeric-looking code that must be treated categorically. */
export const CATEGORICAL_CODE_COLUMNS = ["MSSubClass"];

export const COLUMNS: ColumnMeta[] = [
  // GENERAL
  { key: "MSSubClass", label: "MSSubClass", group: "GENERAL", kind: "categorical", core: true, options: ["20", "30", "40", "45", "50", "60", "70", "75", "80", "85", "90", "120", "150", "160", "180", "190"], description: "Dwelling class involved in the sale" },
  { key: "MSZoning", label: "MSZoning", group: "GENERAL", kind: "categorical", core: true, options: ["RL", "RM", "FV", "RH", "C (all)"], description: "General zoning classification" },
  { key: "Neighborhood", label: "Neighborhood", group: "GENERAL", kind: "categorical", core: true, options: [], description: "Physical location within Ames city limits" },
  { key: "BldgType", label: "BldgType", group: "GENERAL", kind: "categorical", core: true, options: ["1Fam", "2fmCon", "Duplex", "TwnhsE", "Twnhs"] },
  { key: "HouseStyle", label: "HouseStyle", group: "GENERAL", kind: "categorical", core: true, options: ["1Story", "2Story", "1.5Fin", "1.5Unf", "SFoyer", "SLvl", "2.5Fin", "2.5Unf"] },
  { key: "OverallQual", label: "OverallQual", group: "GENERAL", kind: "numeric", core: true, min: 1, max: 10, step: 1, description: "Overall material & finish quality (1-10)" },
  { key: "OverallCond", label: "OverallCond", group: "GENERAL", kind: "numeric", core: true, min: 1, max: 10, step: 1, description: "Overall condition (1-10)" },
  // DIMENSIONS
  { key: "LotArea", label: "LotArea", group: "DIMENSIONS", kind: "numeric", core: true, min: 1300, max: 215245, step: 100, unit: "sq ft" },
  { key: "LotFrontage", label: "LotFrontage", group: "DIMENSIONS", kind: "numeric", core: true, min: 21, max: 313, step: 1, unit: "ft" },
  { key: "GrLivArea", label: "GrLivArea", group: "DIMENSIONS", kind: "numeric", core: true, min: 334, max: 5642, step: 10, unit: "sq ft", description: "Above grade living area" },
  { key: "TotalBsmtSF", label: "TotalBsmtSF", group: "DIMENSIONS", kind: "numeric", core: true, min: 0, max: 6110, step: 10, unit: "sq ft" },
  { key: "1stFlrSF", label: "1stFlrSF", group: "DIMENSIONS", kind: "numeric", core: true, min: 334, max: 4692, step: 10, unit: "sq ft" },
  { key: "2ndFlrSF", label: "2ndFlrSF", group: "DIMENSIONS", kind: "numeric", core: true, min: 0, max: 2065, step: 10, unit: "sq ft" },
  // ROOMS
  { key: "BedroomAbvGr", label: "BedroomAbvGr", group: "ROOMS", kind: "numeric", core: true, min: 0, max: 8, step: 1 },
  { key: "FullBath", label: "FullBath", group: "ROOMS", kind: "numeric", core: true, min: 0, max: 3, step: 1 },
  { key: "HalfBath", label: "HalfBath", group: "ROOMS", kind: "numeric", core: true, min: 0, max: 2, step: 1 },
  { key: "KitchenAbvGr", label: "KitchenAbvGr", group: "ROOMS", kind: "numeric", core: true, min: 0, max: 3, step: 1 },
  { key: "TotRmsAbvGrd", label: "TotRmsAbvGrd", group: "ROOMS", kind: "numeric", core: true, min: 2, max: 14, step: 1 },
  { key: "Fireplaces", label: "Fireplaces", group: "ROOMS", kind: "numeric", core: true, min: 0, max: 3, step: 1 },
  { key: "KitchenQual", label: "KitchenQual", group: "ROOMS", kind: "ordinal", core: true, options: QUALITY },
  // CONSTRUCTION
  { key: "YearBuilt", label: "YearBuilt", group: "CONSTRUCTION", kind: "numeric", core: true, min: 1872, max: 2010, step: 1 },
  { key: "YearRemodAdd", label: "YearRemodAdd", group: "CONSTRUCTION", kind: "numeric", core: true, min: 1950, max: 2010, step: 1 },
  { key: "ExterQual", label: "ExterQual", group: "CONSTRUCTION", kind: "ordinal", core: true, options: QUALITY },
  { key: "ExterCond", label: "ExterCond", group: "CONSTRUCTION", kind: "ordinal", core: true, options: QUALITY },
  { key: "RoofStyle", label: "RoofStyle", group: "CONSTRUCTION", kind: "categorical", core: true, options: ["Gable", "Hip", "Gambrel", "Flat", "Shed", "Mansard"] },
  { key: "Exterior1st", label: "Exterior1st", group: "CONSTRUCTION", kind: "categorical", core: true, options: ["VinylSd", "HdBoard", "MetalSd", "Wd Sdng", "Plywood", "CemntBd", "BrkFace", "WdShing", "Stucco", "AsbShng", "Stone", "ImStucco", "CBlock", "AsphShn", "Other"] },
  { key: "Foundation", label: "Foundation", group: "CONSTRUCTION", kind: "categorical", core: false, options: ["PConc", "CBlock", "BrkTil", "Slab", "Stone", "Wood"] },
  { key: "HeatingQC", label: "HeatingQC", group: "CONSTRUCTION", kind: "ordinal", core: false, options: QUALITY },
  { key: "CentralAir", label: "CentralAir", group: "CONSTRUCTION", kind: "ordinal", core: false, options: ["N", "Y"] },
  { key: "Electrical", label: "Electrical", group: "CONSTRUCTION", kind: "categorical", core: false, options: ["SBrkr", "FuseA", "FuseF", "FuseP", "Mix"] },
  // GARAGE
  { key: "GarageCars", label: "GarageCars", group: "GARAGE", kind: "numeric", core: true, min: 0, max: 4, step: 1 },
  { key: "GarageArea", label: "GarageArea", group: "GARAGE", kind: "numeric", core: true, min: 0, max: 1418, step: 10, unit: "sq ft" },
  { key: "GarageYrBlt", label: "GarageYrBlt", group: "GARAGE", kind: "numeric", core: true, min: 1900, max: 2010, step: 1 },
  { key: "GarageType", label: "GarageType", group: "GARAGE", kind: "categorical", core: true, options: ["Attchd", "Detchd", "BuiltIn", "Basment", "CarPort", "NA"] },
  { key: "GarageFinish", label: "GarageFinish", group: "GARAGE", kind: "ordinal", core: true, options: ["NA", "Unf", "RFn", "Fin"] },
  // OUTDOOR
  { key: "WoodDeckSF", label: "WoodDeckSF", group: "OUTDOOR", kind: "numeric", core: true, min: 0, max: 857, step: 10, unit: "sq ft" },
  { key: "OpenPorchSF", label: "OpenPorchSF", group: "OUTDOOR", kind: "numeric", core: true, min: 0, max: 547, step: 10, unit: "sq ft" },
  { key: "EnclosedPorch", label: "EnclosedPorch", group: "OUTDOOR", kind: "numeric", core: true, min: 0, max: 552, step: 10, unit: "sq ft" },
  { key: "3SsnPorch", label: "3SsnPorch", group: "OUTDOOR", kind: "numeric", core: false, min: 0, max: 508, step: 10, unit: "sq ft" },
  { key: "ScreenPorch", label: "ScreenPorch", group: "OUTDOOR", kind: "numeric", core: false, min: 0, max: 480, step: 10, unit: "sq ft" },
  { key: "PoolArea", label: "PoolArea", group: "OUTDOOR", kind: "numeric", core: true, min: 0, max: 738, step: 10, unit: "sq ft" },
  { key: "Fence", label: "Fence", group: "OUTDOOR", kind: "ordinal", core: true, options: ["NA", "MnWw", "GdWo", "MnPrv", "GdPrv"] },
  { key: "LotShape", label: "LotShape", group: "OUTDOOR", kind: "ordinal", core: false, options: ["IR3", "IR2", "IR1", "Reg"] },
  { key: "LandSlope", label: "LandSlope", group: "OUTDOOR", kind: "ordinal", core: false, options: ["Sev", "Mod", "Gtl"] },
  { key: "PavedDrive", label: "PavedDrive", group: "OUTDOOR", kind: "ordinal", core: false, options: ["N", "P", "Y"] },
  // BASEMENT
  { key: "BsmtQual", label: "BsmtQual", group: "BASEMENT", kind: "ordinal", core: false, options: QUALITY },
  { key: "BsmtCond", label: "BsmtCond", group: "BASEMENT", kind: "ordinal", core: false, options: QUALITY },
  { key: "BsmtExposure", label: "BsmtExposure", group: "BASEMENT", kind: "ordinal", core: false, options: ["NA", "No", "Mn", "Av", "Gd"] },
  { key: "BsmtFinType1", label: "BsmtFinType1", group: "BASEMENT", kind: "ordinal", core: false, options: BSMT_FIN },
  { key: "BsmtFinSF1", label: "BsmtFinSF1", group: "BASEMENT", kind: "numeric", core: false, min: 0, max: 5644, step: 10, unit: "sq ft" },
  { key: "BsmtFinType2", label: "BsmtFinType2", group: "BASEMENT", kind: "ordinal", core: false, options: BSMT_FIN },
  { key: "BsmtFinSF2", label: "BsmtFinSF2", group: "BASEMENT", kind: "numeric", core: false, min: 0, max: 1474, step: 10, unit: "sq ft" },
  { key: "BsmtUnfSF", label: "BsmtUnfSF", group: "BASEMENT", kind: "numeric", core: false, min: 0, max: 2336, step: 10, unit: "sq ft" },
  { key: "BsmtFullBath", label: "BsmtFullBath", group: "BASEMENT", kind: "numeric", core: false, min: 0, max: 3, step: 1 },
  { key: "BsmtHalfBath", label: "BsmtHalfBath", group: "BASEMENT", kind: "numeric", core: false, min: 0, max: 2, step: 1 },
  // SITE
  { key: "LotConfig", label: "LotConfig", group: "SITE", kind: "categorical", core: false, options: ["Inside", "Corner", "CulDSac", "FR2", "FR3"] },
  { key: "Condition1", label: "Condition1", group: "SITE", kind: "categorical", core: false, options: ["Norm", "Feedr", "Artery", "RRAn", "PosN", "RRAe", "PosA", "RRNn", "RRNe"] },
  { key: "Condition2", label: "Condition2", group: "SITE", kind: "categorical", core: false, options: ["Norm", "Feedr", "Artery", "RRAn", "PosN", "RRAe", "PosA", "RRNn", "RRNe"] },
  { key: "Alley", label: "Alley", group: "SITE", kind: "categorical", core: false, options: ["NA", "Grvl", "Pave"] },
  { key: "MiscVal", label: "MiscVal", group: "SITE", kind: "numeric", core: false, min: 0, max: 15500, step: 50, unit: "$" },
  { key: "FireplaceQu", label: "FireplaceQu", group: "SITE", kind: "ordinal", core: false, options: QUALITY },
  // SALE
  { key: "MoSold", label: "MoSold", group: "SALE", kind: "numeric", core: false, min: 1, max: 12, step: 1 },
  { key: "YrSold", label: "YrSold", group: "SALE", kind: "numeric", core: false, min: 2006, max: 2010, step: 1 },
  { key: "SaleType", label: "SaleType", group: "SALE", kind: "categorical", core: false, options: ["WD", "New", "COD", "ConLD", "ConLw", "ConLI", "CWD", "Oth", "Con"] },
  { key: "SaleCondition", label: "SaleCondition", group: "SALE", kind: "categorical", core: false, options: ["Normal", "Partial", "Abnorml", "Family", "Alloca", "AdjLand"] },
  { key: "MasVnrArea", label: "MasVnrArea", group: "SALE", kind: "numeric", core: false, min: 0, max: 1600, step: 10, unit: "sq ft" },
];

export const COLUMN_MAP: Record<string, ColumnMeta> = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));

export const IGNORED_COLUMNS = ["Id", "SalePrice", "RoofMatl", "Heating", "MiscFeature", "Utilities", "Street"];

/**
 * Ames, Iowa neighbourhood codes as shipped in the Kaggle dataset, with the
 * long-form names documented alongside the Ames Housing study. These are
 * *statistical* regions only — the dataset contains no per-property GPS
 * coordinates, so the platform never places individual houses on the globe.
 */
export const NEIGHBORHOOD_NAMES: Record<string, string> = {
  NAmes: "North Ames",
  CollgCr: "College Creek",
  OldTown: "Old Town",
  Edwards: "Edwards",
  Somerst: "Somerset",
  Gilbert: "Gilbert",
  NridgHt: "Northridge Heights",
  Sawyer: "Sawyer",
  NWAmes: "Northwest Ames",
  SawyerW: "Sawyer West",
  BrkSide: "Brookside",
  Crawfor: "Crawford",
  Mitchel: "Mitchel",
  NoRidge: "Northridge",
  Timber: "Timberland",
  IDOTRR: "Iowa DOT & Rail Road",
  ClearCr: "Clear Creek",
  StoneBr: "Stone Brook",
  SWISU: "South & West of ISU",
  MeadowV: "Meadow Village",
  Blmngtn: "Bloomington Heights",
  BrDale: "Briardale",
  Veenker: "Veenker",
  NPkVill: "Northpark Villa",
  Blueste: "Bluestem",
};

export const AMES_CITY = { name: "Ames, Iowa", lat: 42.0347, lon: -93.6199, zoom: 12 };

/** Verified public coordinates used by the built-in offline gazetteer. */
export const GAZETTEER: { name: string; country: string; lat: number; lon: number }[] = [
  { name: "Ames", country: "Iowa, United States", lat: 42.0347, lon: -93.6199 },
  { name: "Des Moines", country: "Iowa, United States", lat: 41.5868, lon: -93.625 },
  { name: "Iowa City", country: "Iowa, United States", lat: 41.6611, lon: -91.5302 },
  { name: "Cedar Rapids", country: "Iowa, United States", lat: 41.9779, lon: -91.6656 },
  { name: "New York", country: "United States", lat: 40.7128, lon: -74.006 },
  { name: "Los Angeles", country: "United States", lat: 34.0522, lon: -118.2437 },
  { name: "Chicago", country: "United States", lat: 41.8781, lon: -87.6298 },
  { name: "Miami", country: "United States", lat: 25.7617, lon: -80.1918 },
  { name: "San Francisco", country: "United States", lat: 37.7749, lon: -122.4194 },
  { name: "Seattle", country: "United States", lat: 47.6062, lon: -122.3321 },
  { name: "Austin", country: "United States", lat: 30.2672, lon: -97.7431 },
  { name: "Denver", country: "United States", lat: 39.7392, lon: -104.9903 },
  { name: "Toronto", country: "Canada", lat: 43.6532, lon: -79.3832 },
  { name: "Vancouver", country: "Canada", lat: 49.2827, lon: -123.1207 },
  { name: "Mexico City", country: "Mexico", lat: 19.4326, lon: -99.1332 },
  { name: "London", country: "United Kingdom", lat: 51.5072, lon: -0.1276 },
  { name: "Paris", country: "France", lat: 48.8566, lon: 2.3522 },
  { name: "Berlin", country: "Germany", lat: 52.52, lon: 13.405 },
  { name: "Madrid", country: "Spain", lat: 40.4168, lon: -3.7038 },
  { name: "Rome", country: "Italy", lat: 41.9028, lon: 12.4964 },
  { name: "Amsterdam", country: "Netherlands", lat: 52.3676, lon: 4.9041 },
  { name: "Stockholm", country: "Sweden", lat: 59.3293, lon: 18.0686 },
  { name: "Lisbon", country: "Portugal", lat: 38.7223, lon: -9.1393 },
  { name: "Dubai", country: "United Arab Emirates", lat: 25.2048, lon: 55.2708 },
  { name: "Singapore", country: "Singapore", lat: 1.3521, lon: 103.8198 },
  { name: "Tokyo", country: "Japan", lat: 35.6762, lon: 139.6503 },
  { name: "Seoul", country: "South Korea", lat: 37.5665, lon: 126.978 },
  { name: "Shanghai", country: "China", lat: 31.2304, lon: 121.4737 },
  { name: "Mumbai", country: "India", lat: 19.076, lon: 72.8777 },
  { name: "Sydney", country: "Australia", lat: -33.8688, lon: 151.2093 },
  { name: "Melbourne", country: "Australia", lat: -37.8136, lon: 144.9631 },
  { name: "Auckland", country: "New Zealand", lat: -36.8485, lon: 174.7633 },
  { name: "Cape Town", country: "South Africa", lat: -33.9249, lon: 18.4241 },
  { name: "Nairobi", country: "Kenya", lat: -1.2921, lon: 36.8219 },
  { name: "São Paulo", country: "Brazil", lat: -23.5505, lon: -46.6333 },
  { name: "Buenos Aires", country: "Argentina", lat: -34.6037, lon: -58.3816 },
  { name: "Istanbul", country: "Türkiye", lat: 41.0082, lon: 28.9784 },
  { name: "Cairo", country: "Egypt", lat: 30.0444, lon: 31.2357 },
  { name: "Reykjavík", country: "Iceland", lat: 64.1466, lon: -21.9426 },
  { name: "Zurich", country: "Switzerland", lat: 47.3769, lon: 8.5417 },
];

export interface EngineeredFeature {
  key: string;
  label: string;
  group: FeatureGroup;
  formula: string;
  rationale: string;
  enabledByDefault: boolean;
}

export const ENGINEERED_FEATURES: EngineeredFeature[] = [
  {
    key: "TotalSF",
    label: "TotalSF",
    group: "DIMENSIONS",
    formula: "TotalBsmtSF + 1stFlrSF + 2ndFlrSF",
    rationale: "Total usable floor area across basement and both above-grade floors.",
    enabledByDefault: true,
  },
  {
    key: "TotalBathrooms",
    label: "TotalBathrooms",
    group: "ROOMS",
    formula: "FullBath + 0.5*HalfBath + BsmtFullBath + 0.5*BsmtHalfBath",
    rationale: "Single comparable bathroom count including basement facilities.",
    enabledByDefault: true,
  },
  {
    key: "HouseAgeAtSale",
    label: "HouseAgeAtSale",
    group: "CONSTRUCTION",
    formula: "YrSold - YearBuilt",
    rationale: "Age of the building at the moment of the transaction.",
    enabledByDefault: true,
  },
  {
    key: "YearsSinceRemodel",
    label: "YearsSinceRemodel",
    group: "CONSTRUCTION",
    formula: "YrSold - YearRemodAdd",
    rationale: "Elapsed time since the last remodel; 0 when never remodelled.",
    enabledByDefault: true,
  },
  {
    key: "TotalPorchSF",
    label: "TotalPorchSF",
    group: "OUTDOOR",
    formula: "WoodDeckSF + OpenPorchSF + EnclosedPorch + 3SsnPorch + ScreenPorch",
    rationale: "Aggregate outdoor living surface.",
    enabledByDefault: true,
  },
  {
    key: "TotalQualityScore",
    label: "TotalQualityScore",
    group: "CONSTRUCTION",
    formula: "2*OverallQual + ord(ExterQual) + ord(KitchenQual) + ord(BsmtQual) + ord(GarageFinish) + ord(HeatingQC)",
    rationale: "Composite finish-quality index built from the documented ordinal scales.",
    enabledByDefault: true,
  },
  {
    key: "TotalGarageCapacity",
    label: "TotalGarageCapacity",
    group: "GARAGE",
    formula: "GarageCars * GarageArea",
    rationale: "Interaction term capturing both bay count and physical garage size.",
    enabledByDefault: true,
  },
  {
    key: "LivAreaPerRoom",
    label: "LivAreaPerRoom",
    group: "DIMENSIONS",
    formula: "GrLivArea / max(TotRmsAbvGrd, 1)",
    rationale: "Average room size — separates large few-room homes from compact many-room homes.",
    enabledByDefault: false,
  },
  {
    key: "HasPool",
    label: "HasPool",
    group: "OUTDOOR",
    formula: "PoolArea > 0 ? 1 : 0",
    rationale: "Binary pool indicator; PoolArea is zero for 99% of records.",
    enabledByDefault: false,
  },
  {
    key: "Remodeled",
    label: "Remodeled",
    group: "CONSTRUCTION",
    formula: "YearRemodAdd != YearBuilt ? 1 : 0",
    rationale: "Flags properties that were remodelled after construction.",
    enabledByDefault: false,
  },
];

export const ENGINEERED_KEYS = ENGINEERED_FEATURES.map((f) => f.key);

/** Human readable description of every raw Ames column (data_description.txt). */
export const COLUMN_DESCRIPTIONS: Record<string, string> = {
  MSSubClass: "Identifies the type of dwelling involved in the sale",
  MSZoning: "General zoning classification of the sale",
  LotFrontage: "Linear feet of street connected to the property",
  LotArea: "Lot size in square feet",
  Neighborhood: "Physical locations within Ames city limits",
  OverallQual: "Rates the overall material and finish quality of the house (1=very poor … 10=very excellent)",
  OverallCond: "Rates the overall condition of the house",
  YearBuilt: "Original construction date",
  YearRemodAdd: "Remodel date (equals construction date if no remodel)",
  GrLivArea: "Above grade living area in square feet",
  TotalBsmtSF: "Total square feet of basement area",
  GarageCars: "Size of garage in car capacity",
  GarageArea: "Size of garage in square feet",
  SalePrice: "The property's sale price in dollars — the prediction target",
};
