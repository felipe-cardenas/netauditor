import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { HEADER_LABELS, HEADER_TOOLTIPS, headerLabel } from './columns'
import { HEADER_LABELS_EN, HEADER_TOOLTIPS_EN, headerLabelEn } from './columns.en'
import { en, type Dict } from './en'
import { es } from './es'
import { LANG_KEY, getLang, type Lang } from './labels'
import { COMPARISON_OPS, COND_DESCS, COND_TYPES, OPS_BY_TYPE, PARSED_OPS, THRESHOLD_OPS, ruleText } from './rules'
import { COND_DESCS_EN, COND_TYPES_EN, OPS_BY_TYPE_EN, ruleTextEn, type RuleText } from './rules.en'

export type { Lang } from './labels'

const DICTS: Record<Lang, Dict> = { es, en }

const COLUMNS = {
  es: { HEADER_LABELS, HEADER_TOOLTIPS, headerLabel },
  en: { HEADER_LABELS: HEADER_LABELS_EN, HEADER_TOOLTIPS: HEADER_TOOLTIPS_EN, headerLabel: headerLabelEn },
}

const RULES = {
  es: { ruleText: ruleText as RuleText, COND_TYPES, COND_DESCS, OPS_BY_TYPE, PARSED_OPS, THRESHOLD_OPS, COMPARISON_OPS },
  en: {
    ruleText: ruleTextEn,
    COND_TYPES: COND_TYPES_EN,
    COND_DESCS: COND_DESCS_EN,
    OPS_BY_TYPE: OPS_BY_TYPE_EN,
    PARSED_OPS: OPS_BY_TYPE_EN.parsed_field!,
    THRESHOLD_OPS: OPS_BY_TYPE_EN.threshold!,
    COMPARISON_OPS: OPS_BY_TYPE_EN.comparison!,
  },
}

interface LangContext {
  lang: Lang
  setLang: (l: Lang) => void
}

const Ctx = createContext<LangContext>({ lang: 'es', setLang: () => {} })

/** Debe ir dentro de QueryClientProvider: al cambiar de idioma invalida todas las consultas. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [lang, setLangState] = useState<Lang>(getLang)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback(
    (l: Lang) => {
      try {
        localStorage.setItem(LANG_KEY, l)
      } catch {
        /* sin almacenamiento: el idioma vale solo para esta sesión */
      }
      document.documentElement.lang = l
      setLangState(l)
      void qc.invalidateQueries()
    },
    [qc],
  )

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLang(): LangContext {
  return useContext(Ctx)
}

export function useT(): Dict {
  return DICTS[useContext(Ctx).lang]
}

export function useColumns() {
  return COLUMNS[useContext(Ctx).lang]
}

export function useRuleText() {
  return RULES[useContext(Ctx).lang]
}
