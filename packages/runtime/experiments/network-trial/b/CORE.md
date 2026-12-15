# Airplay clearing

The only business input is exactly `{"at":T}`, an integer second from 0 through 1000000. These synthetic journals are in fixed role order. Each JSON row requires exactly the keys listed in order. No nulls, coercion or implicit defaults. All numbers are safe integers. IDs are ASCII strings matching the entire pattern `[A-Za-z0-9:_-]{1,40}`. All fields are IDs except the following.

- rev is 1 through 999. filed, start and aired are seconds 0 through 1000000. end is an integer greater than start and at most 1000001.
- slots is 1 through 100, rate is 1 through 10000 cents and seconds is 1 through 600.
- state is the string `on` or `off`. Only licences may additionally use the literal string `*` for song or station. Each wildcard matches every ID in that field.

For each journal separately enforce three independent unique tuples in the order shown. Compare components exactly, including embedded colons. Do not assume cross-journal uniqueness. Semantic claims are exact string maps.

1. **mandates** identify the sole issuer authorized for a song in an area.
   - Fields `event receipt song area rev filed issuer state`
   - Unique `[event]`, `[receipt]`, `[song,area,rev]`
   - Claims `{"basis":"exclusive","scope":"song-area","authority":"issuer"}`
2. **licences** grant rights within a half-open time window.
   - Fields `event receipt issuer permit rev filed song area station start end slots rate state`
   - Unique `[event]`, `[receipt]`, `[issuer,permit,rev]`
   - Claims `{"basis":"permission","window":"half-open","price":"started-minute"}`
3. **plays** report spins on stations.
   - Fields `event receipt station spin rev filed song area aired seconds state`
   - Unique `[event]`, `[receipt]`, `[station,spin,rev]`
   - Claims `{"basis":"broadcast","clock":"seconds","identity":"station-spin"}`

## Shared rules

At snapshot x retain only rows with filed <= x. Per last unique tuple excluding rev take greatest rev, regardless of filing order. Keep that winner only if on. An off winner cancels the entire history at x. Apply time and scope filters after this selection. Input order has no significance.

Always use plays at snapshot T with aired <= T. Order by aired ascending then play event ascending. All string ordering is ascending ASCII, shorter prefix first. For a play and second t at rights snapshot x, use mandates and licences at x. Find the mandate for the exact song and area. A licence qualifies only with that mandate's issuer, exact area, matching song and station, and start <= t < end. Unless specified use x=T, t=aired and the full reported duration, even when a play is ongoing. One licence may cover the entire play based on its first second. The fee for d positive seconds on a licence is rate times ceil(d/60). Cheapest breaks equal fees by licence event.

Output only the specified JSON. Play, mandate and licence references are always the respective event strings. Use `~` for absent references and zero cents for uncovered time.
