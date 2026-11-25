/** The words the site's own pages say, in English and Dutch. Add a language here (`de: { … }`) and its pages use it. */
const WORDS = {
  nl: {
    articles: 'Artikelen',
    nothingYet: 'Nog niets gepubliceerd.',
    newer: 'Nieuwer',
    older: 'Ouder',
    readMore: 'Lees verder',
    allArticles: 'Alle artikelen',
    search: 'Zoeken',
    searchLabel: 'Zoek in de artikelen',
    noResults: 'Niets gevonden voor deze zoekterm.',
    moreResults: 'Meer resultaten',
    languages: 'Talen',
    preview: 'Voorbeeld',
    previewOfDraft: 'Voorbeeld van een concept: nog niet gepubliceerd.',
    previewOfSet: 'Voorbeeld van {name}: nog niet gepubliceerd.',
    allInSet: 'Alles in dit voorbeeld'
  },
  en: {
    articles: 'Articles',
    nothingYet: 'Nothing published yet.',
    newer: 'Newer',
    older: 'Older',
    readMore: 'Read more',
    allArticles: 'All articles',
    search: 'Search',
    searchLabel: 'Search the articles',
    noResults: 'Nothing found for this search.',
    moreResults: 'More results',
    languages: 'Languages',
    preview: 'Preview',
    previewOfDraft: 'Preview of a draft: not published yet.',
    previewOfSet: 'Preview of {name}: not published yet.',
    allInSet: 'Everything in this preview'
  }
} as const

export type Words = (typeof WORDS)[keyof typeof WORDS]

/** The words in `locale` (`nl-BE` takes `nl`), else English. */
export const wordsIn = (locale: string): Words => {
  const language = locale.toLowerCase().split(/[-_]/)[0] as string
  return (Object.hasOwn(WORDS, language) ? WORDS[language as keyof typeof WORDS] : WORDS.en)
}
