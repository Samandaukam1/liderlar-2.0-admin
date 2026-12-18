# Candidate ranking profile views

The admin ranking page shows lifetime **counted profile visits** next to scores.
`profile_views.is_counted = true` follows the existing daily deduplication and
anti-fraud policy. It is not the all-time number of distinct people. Existing
ranking scores and candidate data are never modified by this feature.

Score-only requests retain the original `get_candidate_rankings` RPC and one
aggregate lookup for the visible page's candidate IDs. Missing counts show “—”
and a retry message, never a fabricated zero.

View filters: `minViews`, `maxViews`, `zeroViews`; view sorts: `views_asc` /
`views_desc`. Inputs accept only safe non-negative integers. Bounds are inclusive.
These combine with existing name, score, region and complete Tashkent date filters.
Ties use the chosen creation-date order and then candidate ID. The global rank
column is not recomputed when sorting locally by a different measure.

View-filtered requests and exports use the additive, service-role-only
`get_candidate_rankings_with_views` function. It counts eligible candidates before
filtering, sorting, statistics and pagination, returning at most 20 page rows or
500 export rows. Current-page filtering or downloading every profile-view event
into the app is deliberately avoided.

## Deployment prerequisite

Apply `supabase/migrations/20261218120000_candidate_ranking_view_filters.sql` before
using the new view filters. The previous ranking RPC and existing data remain
unchanged. This migration requires an authenticated database/management connection;
the application's service-role REST key cannot create SQL functions. The migration was validated in isolated PostgreSQL (PGlite). On 2026-12-18 the
user applied it to the live project. Read-only live checks then verified both
view sorts, inclusive bounds, zero-view filtering, contradictory bounds, legacy
score queries and an independent counted-visit total. No candidate/view data was
modified by those checks.

## Validation

`candidate-ranking-view-filters.test.ts` verifies input compatibility plus real
PostgreSQL filtering over 601 candidates, uncounted visits, empty and contradictory
bounds, combinations of score/view filters, both tie orders, all four sorts,
statistics, page clamping, complete multi-chunk exports and service-only access.
The migration is run twice to check repeatability. Existing ranking SQL tests also
pass unchanged.

Run SQL tests with:

```
PGLITE_MODULE=/tmp/liderlar-ranking-sql/node_modules/@electric-sql/pglite/dist/index.js node --test tests/candidate-ranking-view-filters.test.ts tests/candidate-rankings-sql.test.ts
```
