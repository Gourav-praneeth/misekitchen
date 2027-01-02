// Older cloud builds wrote signed-in data into unscoped keys at sign-out.
// Only installations without cloud accounts can safely reuse those keys.
export function demoKey(key: string, cloud: boolean) {
  return cloud ? 'demo:' + key : key
}

export function readDemo(key: string, cloud: boolean, signedIn: boolean) {
  if (signedIn) return null
  return localStorage.getItem(demoKey(key, cloud))
}

export function reminderStorageKey(userId: string | undefined, cloud: boolean) {
  const key = 'mise-meal-reminders-v1'
  return userId ? key + '-' + userId : demoKey(key, cloud)
}
