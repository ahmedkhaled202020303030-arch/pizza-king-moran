-- Restrict branch staff directory reads to authenticated operational profiles.
-- Administrators and operations managers can view all branches.
-- Branch managers can view only their own branch.
drop policy if exists "Authenticated users read branch staff" on public.branch_staff;
create policy "Operational profiles read scoped branch staff"
on public.branch_staff
for select
to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.user_id = auth.uid()
      and (
        p.role in ('admin','operations_manager')
        or (p.role = 'branch_manager' and p.branch = branch_staff.branch)
      )
  )
);
