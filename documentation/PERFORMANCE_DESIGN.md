# Performance design

List endpoints return page and total metadata and enforce a maximum page size. The schema indexes ownership and status lookups. Global text matching across projected records is suitable for a small dataset and can require scans as volume grows. Monthly metrics and anomaly rules are computed in memory on a capped 10,000-record sample. Use tested database aggregation and measured cursor pagination if the dataset grows. The recorded rating benchmark is a correctness and timing sample on this machine.
