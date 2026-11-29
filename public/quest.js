// The Sovran Quest page (module quest). Since the owner switched everyone over in one go (his launch rule of 28 Nov 2026),
// it is the new Quest only: public/quest-new.js, after the design he approved (sketch version 26). The Quest before it,
// with its plain link to Xperiencify for the daily practice, is gone.
//   /quest  this week          /quest/week-<n>[/daily|/homework]  a week        /quest/calls  Group Calls

export async function showQuest(sub) {
  const { showQuestNew } = await import('./quest-new.js');
  return showQuestNew(sub);
}
