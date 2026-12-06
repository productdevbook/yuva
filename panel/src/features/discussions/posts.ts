import type { Discussion, DiscussionPost } from "@/lib/api"

export function openingPost(d: Discussion): DiscussionPost {
  return {
    id: d.opening_post_id,
    discussion_id: d.id,
    opening: true,
    body: d.body,
    body_html: d.body_html,
    author: d.author,
    state: d.state,
    votes: d.votes,
    accepted: false,
    deleted: !!d.deleted,
    created_at: d.created_at,
    edited_at: d.edited_at,
  }
}

export function orderPosts(posts: DiscussionPost[]) {
  return posts
    .filter((p) => !p.parent_post_id)
    .flatMap((p) => [p, ...posts.filter((reply) => reply.parent_post_id === p.id)])
}
