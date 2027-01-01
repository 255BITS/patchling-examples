-- Profiles
alter table profiles enable row level security;

create policy "profiles are visible" on profiles
  for select using (true);

create policy "people create their profile" on profiles
  for insert to authenticated with check (id = auth.uid());

create policy "people edit their profile" on profiles
  for update to authenticated using (id = auth.uid());

-- Crews
alter table crews enable row level security;

create policy "crews are visible" on crews
  for select to authenticated using (true);

create policy "anyone can start a crew" on crews
  for insert to authenticated with check (owner_id = auth.uid());

create policy "owners rename their crew" on crews
  for update to authenticated using (owner_id = auth.uid());

create policy "owners delete their crew" on crews
  for delete to authenticated using (owner_id = auth.uid());

-- Crew members
alter table crew_members enable row level security;

create policy "people see their memberships" on crew_members
  for select to authenticated using (person_id = auth.uid());

create policy "people join crews" on crew_members
  for insert to authenticated with check (person_id = auth.uid());

create policy "people update their membership" on crew_members
  for update to authenticated using (person_id = auth.uid());

create policy "people leave, owners remove" on crew_members
  for delete to authenticated using (
    person_id = auth.uid()
    or exists (select 1 from crews where crews.id = crew_id and crews.owner_id = auth.uid())
  );

-- Tasks
alter table tasks enable row level security;

create policy "signed-in people use tasks" on tasks
  for all to authenticated using (auth.uid() is not null);

-- Journal
create policy "writers use their journal" on journal
  for all to authenticated using (writer_id = auth.uid());

-- Dues
alter table dues enable row level security;

create policy "people see their dues" on dues
  for select to authenticated using (
    person_id = auth.uid()
    or exists (select 1 from crews where crews.id = crew_id and crews.owner_id = auth.uid())
  );

create policy "dues are added" on dues
  for insert to authenticated with check (true);

create policy "owners change dues" on dues
  for update to authenticated
  using (exists (select 1 from crews where crews.id = crew_id and crews.owner_id = auth.uid()))
  with check (true);

create policy "owners delete dues" on dues
  for delete to authenticated
  using (exists (select 1 from crews where crews.id = crew_id and crews.owner_id = auth.uid()));
