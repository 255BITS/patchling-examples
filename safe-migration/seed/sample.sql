-- A few rows from the live shop, with invented people.

insert into products (id, name, pence, retired) values
  (1, 'Oak glaze mug', 1400, false),
  (2, 'Deep blue bowl', 2250, false),
  (3, 'Bud vase', 950, false),
  (4, 'Salt pig', 1800, true);

insert into orders (id, placed_on, customer_name, customer_email, status, note) values
  (1, '2026-03-02', 'Iris Thorn', 'iris@example.test', 'sent', null),
  (2, '2026-03-04', 'Wren Dale', null, 'sent', 'Paid in cash'),
  (3, '2026-03-04', null, null, 'sent', null),
  (4, '2026-03-09', 'iris  thorn', ' Iris@Example.test', 'sent', 'Gift wrap'),
  (5, '2026-03-15', 'Iris Thorn', 'thorn.i@example.test', 'cancelled', null),
  (6, '2026-04-01', ' wren dale ', null, 'sent', null),
  (7, '2026-04-03', 'Odo Marsh', 'odo@example.test', 'sent', null),
  (8, '2026-04-18', 'Iris Thorn', 'IRIS@example.test ', 'packed', null),
  (9, '2026-04-20', 'Odo Marsh-Lind', 'odo@example.test', 'new', 'Ring the side bell'),
  (10, '2026-04-21', null, null, 'sent', null),
  (11, '2026-04-22', 'Wren Dale', null, 'new', null);

insert into order_lines (order_id, product_id, quantity, pence) values
  (1, 1, 2, 1400), (1, 3, 1, 950), (2, 2, 1, 2100), (3, 3, 3, 950), (4, 4, 1, 1800),
  (5, 2, 4, 2250), (6, 1, 1, 1400), (7, 1, 6, 1300), (8, 2, 1, 2250), (9, 3, 2, 950),
  (10, 1, 1, 1400), (11, 2, 2, 2250);

insert into refunds (order_id, paid_on, pence, reason) values
  (4, '2026-03-20', 1800, 'Cracked in the post'),
  (7, '2026-04-10', 1300, 'One mug too many');

select setval('orders_id_seq', (select max(id) from orders));
