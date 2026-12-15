# Additional providers

Business rules, envelope and claims stay as in SPEC. Each example is one element of rows. Require literal punctuation and case, and canonical types unless remapped here. Each pair shares one layout.

## trailers via open_nodes

`graph_history` is equivalent. `graph_current` changes only history to "latest_only".

```json
{"name":"lot/0012/A1","stamp":[980,3],"gate":10,"dock":4,"at":1005,"class":1,"size":[10,805,5500125]}
```

Name is literal lot/, lot, slash and id. Stamp is [seen,rev]. Numeric gate 10/20/90 means clear/held/void respectively. Dock is a JSON integer in 0..999, zero-pad to three digits for port. At gives ready. Numeric class 1/2 means standard/tall. Size is [whole metres, residual millimetres, g]. First two are nonnegative integers with residual <= 999. Multiply metres by 1000 and add residual for mm. Reject e.g. size [9,1805,5500125].

## sailings via read_query

`manifest_spare` is equivalent. `manifest_rated` changes only mass to "rated_payload".

```json
{"event_id":"F1","run_no":21,"revision":4,"effective_min":900,"disposition":"GO","origin":"P004","departure_sec":63000,"tall_ok":true,"free_g":10000250,"free_mm":22500}
```

Map event_id to id, revision to rev, effective_min to seen, free_g to g and free_mm to mm. Run_no is a JSON integer in 0..9999, zero-pad to four digits for run. Disposition GO/STOP/DROP means open/closed/void respectively. Strip literal P from origin for port. Tall_ok is a boolean, true for tall and false for standard. Departure_sec is nonnegative integer UTC epoch seconds divisible by 60, divide by 60 for depart. Reject e.g. departure_sec 63001.
