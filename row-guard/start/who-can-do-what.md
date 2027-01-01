# Plotmates: who can see and do what

Plotmates is a small app for people who share a garden plot. This page is what we promise our customers.

- **Signed out.** Sees nothing and changes nothing.
- **Profile.** You see and change only your own. Phone numbers are private, also inside a crew.
- **Crew.** Its members see it. Only its owner renames or deletes it. Anyone signed in can start a crew, and becomes its owner.
- **Crew members.** Everybody in a crew sees who is in it. Only the crew's owner adds people. The owner can remove anyone and each person can leave.
- **Tasks.** Everybody in the crew sees, adds, changes and deletes the crew's tasks.
- **Harvests.** The same as tasks.
- **Messages.** Everybody in the crew reads them and writes under their own name. Only the author changes or deletes a message.
- **Journal.** Private to the person who wrote it.
- **Dues.** You see your own. The crew's owner sees all dues of the crew and is the only one who adds, changes or deletes them.
- **crew_directory.** Names of the people in your crews, for everybody in them. No phone numbers.
- **crew_balance(crew).** The money in the pot. Everybody in the crew may ask for it, nobody else.

## How the database is called

The browser talks to Postgres directly. Signed-out visitors arrive as the role `anon` and signed-in people as
`authenticated`. `auth.uid()` returns the id of the signed-in person, or null. Both roles get every privilege on each new
table, view and function in `public`, because that is how our host sets up a project.
