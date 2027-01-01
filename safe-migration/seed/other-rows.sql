-- Rows the model never sees: the same kinds of trouble, other orders and other people.
insert into products (id, name, pence, retired) values (1, 'Oak glaze mug', 1400, false), (2, 'Deep blue bowl', 2250, false), (3, 'Bud vase', 950, false), (5, 'Tea bowl', 1650, true);
insert into orders (id, placed_on, customer_name, customer_email, status, note) values
  (1, '2026-05-01', '  Juno   Vale', ' JUNO@example.test', 'sent', null),
  (2, '2026-05-02', null, null, 'sent', 'Counter'),
  (4, '2026-05-02', 'Kit Sorrel', null, 'packed', null),
  (5, '2026-05-03', 'Kit Sorrel', 'kit@example.test', 'sent', 'Same name as order 4'),
  (6, '2026-05-05', 'KIT  SORREL', null, 'packed', null),
  (8, '2026-05-09', 'Kit Sorrel', 'k.sorrel@example.test', 'sent', null),
  (9, '2026-05-11', 'Mags O''Dell', 'mags@example.test', 'cancelled', null),
  (11, '2026-06-01', 'Juno Vale', 'juno@example.test', 'new', null),
  (12, '2026-06-03', 'kit sorrel', 'Kit@Example.test', 'sent', null),
  (13, '2026-06-04', 'Wren Dale', 'wren@example.test', 'sent', null),
  (14, '2026-06-07', 'Kit Sorrel ', 'KIT@example.test', 'new', null),
  (15, '2026-06-08', 'wren dale', null, 'sent', null),
  (16, '2026-06-09', null, null, 'sent', null),
  (17, '2026-06-09', 'Juno Vale-Ash', 'juno@example.test', 'new', null),
  (20, '2026-06-10', 'Pell Rowan', null, 'sent', null),
  (21, '2026-05-04', 'Kit Sorel', 'kit@example.test', 'sent', 'Typed in late'),
  (22, '2026-05-06', 'pell rowan', null, 'sent', 'Typed in late');
insert into order_lines (order_id, product_id, quantity, pence) values
  (1, 1, 1, 1400), (2, 2, 1, 2250), (4, 3, 2, 950), (5, 5, 2, 1650), (6, 1, 1, 1400), (8, 1, 3, 1350), (9, 2, 1, 2250), (11, 5, 1, 1650),
  (12, 2, 2, 2250), (14, 1, 1, 1400), (15, 3, 5, 900), (16, 5, 1, 1650), (17, 1, 2, 1400), (17, 3, 1, 950), (20, 2, 1, 2200), (21, 3, 2, 950), (22, 2, 1, 2200);
insert into refunds (order_id, paid_on, pence, reason) values (4, '2026-05-20', 250, 'Chipped rim'), (2, '2026-05-21', 1400, 'Brought back');
select setval('orders_id_seq', (select max(id) from orders));
