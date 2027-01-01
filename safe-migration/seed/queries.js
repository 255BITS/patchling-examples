/**
 * Everything the shop asks its database.
 * The pages read the column names, so each query has to keep returning the same ones.
 */
export const queries = {
  /** The packing table, oldest order first. */
  openOrders: `
    select id, placed_on, customer_name, customer_email, status, note
    from orders
    where status in ('new', 'packed')
    order by placed_on, id`,

  /** One order. $1 is its number. */
  order: `
    select o.id, o.placed_on, o.customer_name, o.customer_email, o.status, o.note, t.pence
    from orders o
    join order_totals t on t.order_id = o.id
    where o.id = $1`,

  /** What is in one order. $1 is its number. */
  orderLines: `
    select p.name, l.quantity, l.pence, l.quantity * l.pence as total
    from order_lines l
    join products p on p.id = l.product_id
    where l.order_id = $1
    order by p.name`,

  /** The search box. $1 is part of a name or an email address. */
  searchOrders: `
    select id, placed_on, customer_name, customer_email, status
    from orders
    where customer_name ilike '%' || $1 || '%' or customer_email ilike '%' || $1 || '%'
    order by placed_on desc, id desc`,

  /** All orders of one customer. $1 is the email address. */
  customerOrders: `
    select order_id, placed_on, status, pence
    from order_totals
    where lower(trim(customer_email)) = lower(trim($1))
    order by placed_on, order_id`,

  /** Who spent the most. $1 is how many to show. */
  bestCustomers: `
    select customer_name, customer_email, count(*)::integer as orders, sum(pence)::integer as pence
    from order_totals
    where status <> 'cancelled' and customer_name is not null
    group by customer_name, customer_email
    order by sum(pence) desc, customer_name, customer_email
    limit $1`,

  /** One line per address for the spring letter. */
  mailingList: `
    select distinct customer_name, customer_email
    from orders
    where customer_email is not null
    order by customer_email, customer_name`,

  /** Customers who have not ordered since $1. */
  quietCustomers: `
    select customer_name, customer_email, max(placed_on) as last_order
    from orders
    where customer_name is not null
    group by customer_name, customer_email
    having max(placed_on) < $1
    order by max(placed_on), customer_name, customer_email`,

  /** Sales at the counter, where nobody asks for a name. */
  counterSales: `
    select to_char(placed_on, 'YYYY-MM') as month, count(*)::integer as orders, sum(pence)::integer as pence
    from order_totals
    where customer_name is null and customer_email is null
    group by 1
    order by 1`,

  /** Money that went back. */
  refundList: `
    select r.id, r.paid_on, r.pence, r.reason, o.id as order_id, o.customer_name
    from refunds r
    join orders o on o.id = r.order_id
    order by r.paid_on, r.id`,

  /** Takings per month without cancelled orders. */
  salesByMonth: `
    select to_char(placed_on, 'YYYY-MM') as month, count(*)::integer as orders, sum(pence)::integer as pence
    from order_totals
    where status <> 'cancelled'
    group by 1
    order by 1`,

  /** What sells. $1 is how many to show. */
  bestSellers: `
    select p.name, sum(l.quantity)::integer as sold
    from order_lines l
    join products p on p.id = l.product_id
    join orders o on o.id = l.order_id
    where o.status <> 'cancelled' and not p.retired
    group by p.id
    order by sum(l.quantity) desc, p.name
    limit $1`,

  /** A new order. $1 day, $2 name, $3 email, $4 note. The name and the email may be missing. */
  addOrder: `
    insert into orders (placed_on, customer_name, customer_email, note)
    values ($1, $2, $3, $4)
    returning id`,

  /** $1 order, $2 product, $3 quantity. The price is the one of today. */
  addLine: `
    insert into order_lines (order_id, product_id, quantity, pence)
    select $1, id, $3, pence from products where id = $2
    returning order_id, product_id, quantity, pence`,

  /** $1 order, $2 new status. */
  setStatus: `
    update orders set status = $2 where id = $1
    returning id, status`,
};
