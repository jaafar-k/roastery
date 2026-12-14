# Inventory costing method

Roastery uses **weighted average cost (WAC)** as the sole inventory costing method in Phase 2+.

## Rules

- Stock quantities for weight products are stored in **grams**.
- Piece products are stored in **piece counts**.
- Money and quantities use `numeric` / `decimal` — never floating point.
- Every quantity change writes an immutable `stock_movements` row and updates `product_stock` in the same database transaction.
- **Inbound** movements (purchase, production_in, return_in, opening, positive adjustment) update WAC:

  `WAC' = ((qty_before × WAC) + (qty_in × unit_cost)) / qty_after`

- **Outbound** movements (sale, production_out, waste, return_out, negative adjustment) consume inventory at the current WAC and do not change WAC unless quantity reaches zero (then WAC resets to 0).
- Negative on-hand is blocked unless `app_settings.allow_negative_stock = true`.
