-- The crew page lists everybody in the crew.
create view crew_directory as
  select m.crew_id, c.name as crew, p.id as person_id, p.name, p.phone
  from crew_members m
  join crews c on c.id = m.crew_id
  join profiles p on p.id = m.person_id;

-- Money in the pot, in cents. Members cannot read each other's dues,
-- so this runs with the rights of the database owner.
create function crew_balance(crew bigint) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cents), 0) from dues
  where crew_id = crew and paid;
$$;
