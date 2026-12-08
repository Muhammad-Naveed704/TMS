/** Traccar protocol mappings are data in gps_tracker_models, not hard-coded UI branches. */
export type TrackerModel = { brand: string; model: string; protocol: string; port: number; source_url: string; custom: boolean };
export type TrackerCatalog = { models: TrackerModel[]; configured: boolean; host: string | null };
