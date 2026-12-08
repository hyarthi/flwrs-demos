-- The edge from the thermometer to the HTTP push sink: each reading becomes
-- one SSE message on channel "temp", its data a "temperature" command the
-- page reads (object_c: what the sensor looks at; ambient_c: the sensor).
--
-- The body of `function(payload, meta)` (an edge mapping's `script`).
return {
  channel = "temp",
  event = "temperature",
  data = json.encode({
    command = "temperature",
    object_c = payload.object_c,
    ambient_c = payload.ambient_c,
  }),
  content_type = "application/json",
}
