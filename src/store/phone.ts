import { PAGES, type PhonePage } from '../link/words'
import { saved } from './persist'

/** The pages of paired phones. They belong to this computer, so a phone that is paired anew has them too. */
export const usePhone = saved<{ pages: PhonePage[] }>('phone', () => ({ pages: PAGES }))
