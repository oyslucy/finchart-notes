import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '../../lib/api.ts'
import type { ArticleMessage, ChatExchange } from '../../lib/types.ts'
import { articleKeys } from './queries.ts'

export const chatKeys = {
  messages: (articleId: string) => ['article-chat', articleId] as const,
  quota: ['article-chat', 'quota'] as const,
}

export function useArticleMessages(articleId: string, enabled: boolean) {
  return useQuery({
    queryKey: chatKeys.messages(articleId),
    queryFn: () => api.listArticleMessages(articleId),
    enabled,
  })
}

export function useChatQuota(enabled: boolean) {
  return useQuery({ queryKey: chatKeys.quota, queryFn: api.chatQuota, enabled })
}

/** Puts the answer's messages and the (possibly fixed) article straight into the cache. */
function useApplyExchange(articleId: string) {
  const qc = useQueryClient()
  return (exchange: ChatExchange) => {
    qc.setQueryData(articleKeys.one(articleId), exchange.article)
    qc.setQueryData<ArticleMessage[]>(chatKeys.messages(articleId), (prev = []) => {
      const byId = new Map(prev.map((m) => [m.id, m]))
      for (const m of exchange.messages) byId.set(m.id, m)
      return [...byId.values()]
    })
    void qc.invalidateQueries({ queryKey: chatKeys.quota })
  }
}

export function useAskAboutArticle(articleId: string) {
  const apply = useApplyExchange(articleId)
  return useMutation({
    mutationFn: ({ content, paragraphs }: { content: string; paragraphs: number[] }) =>
      api.askAboutArticle(articleId, content, paragraphs),
    onSuccess: apply,
  })
}

export function useRevertFixes(articleId: string) {
  const apply = useApplyExchange(articleId)
  return useMutation({
    mutationFn: (messageId: string) => api.revertArticleFixes(articleId, messageId),
    onSuccess: apply,
  })
}
