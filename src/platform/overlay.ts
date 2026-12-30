const q = new URLSearchParams(location.search)
/**
 * Which window for the buddies this is. With several screens each has its own, and only one of them talks and brings
 * signals. Everything else, like the page itself, always may.
 */
export const overlay = { screen: q.get('screen'), talks: q.get('talks') !== 'no' }
