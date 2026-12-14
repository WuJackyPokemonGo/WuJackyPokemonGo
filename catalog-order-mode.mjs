// The checkout service can answer before products arrive or after a fallback.
// A null snapshotAt only means live data once the catalog has finished loading.
export function catalogOrderMode(enabled,ready,snapshotAt){
 return enabled===true && ready===true && snapshotAt===null;
}
