import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
  api,
  ApiError,
  unwrap,
  type HelpArticle,
  type HelpArticleBulkChange,
  type HelpArticleCreate,
  type HelpArticleTranslation,
  type HelpArticleUpdate,
} from "@/lib/api"
import { keys, type HelpArticleFilters } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useRefresh } from "@/features/help/centerQueries"

export function useHelpArticles(centerId: string, filters: HelpArticleFilters) {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: keys.helpArticles(ws, centerId, filters),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/help-centers/{centerId}/articles", {
          params: { path: { centerId }, query: { ...filters, cursor: pageParam, limit: 50 } },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled: !!centerId,
  })
}

export function useHelpArticle(centerId: string, articleId: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.helpArticle(ws, centerId, articleId),
    queryFn: () =>
      unwrap(
        api.GET("/v1/help-centers/{centerId}/articles/{articleId}", { params: { path: { centerId, articleId } } })
      ),
    enabled: !!centerId && !!articleId,
  })
}

export function useCreateArticle(centerId: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: HelpArticleCreate) =>
      unwrap(api.POST("/v1/help-centers/{centerId}/articles", { params: { path: { centerId } }, body })),
    onSuccess: refresh,
  })
}

export function useBulkArticles(centerId: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: HelpArticleBulkChange) =>
      unwrap(api.POST("/v1/help-centers/{centerId}/articles/bulk", { params: { path: { centerId } }, body })),
    onSuccess: () => refresh(),
  })
}

export function useArticleMutations(centerId: string, articleId: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const refresh = useRefresh()
  const path = { centerId, articleId }
  const put = (a: HelpArticle) => qc.setQueryData(keys.helpArticle(ws, centerId, articleId), a)
  const withTranslation = (tr: HelpArticleTranslation) => {
    qc.setQueryData<HelpArticle>(keys.helpArticle(ws, centerId, articleId), (old) =>
      old
        ? {
            ...old,
            translations: old.translations.some((x) => x.locale === tr.locale)
              ? old.translations.map((x) => (x.locale === tr.locale ? tr : x))
              : [...old.translations, tr],
          }
        : old
    )
    void qc.invalidateQueries({ queryKey: ["ws", ws, "help", "articles", centerId] })
  }
  return {
    update: useMutation({
      mutationFn: (body: HelpArticleUpdate) =>
        unwrap(api.PATCH("/v1/help-centers/{centerId}/articles/{articleId}", { params: { path }, body })),
      onSuccess: (a) => {
        put(a)
        void refresh()
      },
    }),
    remove: useMutation({
      mutationFn: () => unwrap(api.DELETE("/v1/help-centers/{centerId}/articles/{articleId}", { params: { path } })),
      onSuccess: () => {
        qc.removeQueries({ queryKey: keys.helpArticle(ws, centerId, articleId) })
        return refresh()
      },
    }),
    save: useMutation({
      mutationFn: (v: {
        locale: string
        base_version: number
        title: string
        body: string
        keywords: string
        slug?: string
      }) => {
        const { locale, ...body } = v
        return unwrap(
          api.PUT("/v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}", {
            params: { path: { ...path, locale } },
            body,
          })
        )
      },
      onSuccess: withTranslation,
    }),
    publish: useMutation({
      mutationFn: (v: { locale: string; base_version?: number }) =>
        unwrap(
          api.POST("/v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}/publish", {
            params: { path: { ...path, locale: v.locale } },
            body: { base_version: v.base_version },
          })
        ),
      onSuccess: (tr) => {
        withTranslation(tr)
        void refresh()
      },
    }),
    unpublish: useMutation({
      mutationFn: (locale: string) =>
        unwrap(
          api.POST("/v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}/unpublish", {
            params: { path: { ...path, locale } },
          })
        ),
      onSuccess: (tr) => {
        withTranslation(tr)
        void refresh()
      },
    }),
    removeTranslation: useMutation({
      mutationFn: (locale: string) =>
        unwrap(
          api.DELETE("/v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}", {
            params: { path: { ...path, locale } },
          })
        ),
      onSuccess: refresh,
    }),
    restore: useMutation({
      mutationFn: (v: { locale: string; revisionId: string; base_version: number }) =>
        unwrap(
          api.POST(
            "/v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}/revisions/{revisionId}/restore",
            {
              params: { path: { ...path, locale: v.locale, revisionId: v.revisionId } },
              body: { base_version: v.base_version },
            }
          )
        ),
      onSuccess: withTranslation,
    }),
  }
}

export function useHelpRevisions(centerId: string, articleId: string, locale: string, enabled: boolean) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: keys.helpRevisions(ws, centerId, articleId, locale),
    queryFn: () =>
      unwrap(
        api.GET("/v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}/revisions", {
          params: { path: { centerId, articleId, locale } },
        })
      ).then((r) => r.items),
    enabled,
    gcTime: 0,
  })
}

export function useRenderedMarkdown(centerId: string, body: string) {
  return useQuery({
    queryKey: ["help-render", centerId, body],
    queryFn: () =>
      unwrap(api.POST("/v1/help-centers/{centerId}/render", { params: { path: { centerId } }, body: { body } })).then(
        (r) => r.html
      ),
    enabled: !!centerId,
    staleTime: Infinity,
    gcTime: 60_000,
    placeholderData: (previous) => previous,
    retry: (count, err) => !(err instanceof ApiError) && count < 2,
  })
}

export function useUploadHelpImage(centerId: string) {
  return useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.POST("/v1/help-centers/{centerId}/images", {
          params: { path: { centerId } },
          body: { file: file as unknown as string },
          bodySerializer: () => {
            const form = new FormData()
            form.append("file", file, file.name)
            return form
          },
        })
      ),
  })
}
