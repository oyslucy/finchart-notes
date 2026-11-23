import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '../../lib/api.ts'
import type { ArticleCategory } from '../../lib/types.ts'
import { articleKeys } from './queries.ts'

export const UNCATEGORIZED = '미분류'

export function categoryTitle(
  categories: ArticleCategory[] | undefined,
  id: string | null,
): string | null {
  return id ? (categories?.find((c) => c.id === id)?.title ?? null) : null
}

export const categoryKeys = {
  all: ['article-categories'] as const,
}

export function useArticleCategories() {
  return useQuery({ queryKey: categoryKeys.all, queryFn: api.listArticleCategories })
}

export function useCreateArticleCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.createArticleCategory,
    onSuccess: (category) => {
      qc.setQueryData<ArticleCategory[]>(categoryKeys.all, (prev = []) => [...prev, category])
    },
  })
}

export function useRenameArticleCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      api.renameArticleCategory(id, title),
    onSuccess: (category) => {
      qc.setQueryData<ArticleCategory[]>(categoryKeys.all, (prev = []) =>
        prev.map((c) => (c.id === category.id ? category : c)),
      )
    },
  })
}

/** The category's articles stay; the server leaves them uncategorized. */
export function useDeleteArticleCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.deleteArticleCategory,
    onSuccess: (_void, id) => {
      qc.setQueryData<ArticleCategory[]>(categoryKeys.all, (prev = []) =>
        prev.filter((c) => c.id !== id),
      )
      void qc.invalidateQueries({ queryKey: articleKeys.all })
    },
  })
}
