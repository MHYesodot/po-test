import neo4j, { type Driver } from "neo4j-driver";

const globalForGraph = globalThis as unknown as {
  neo4jDriver?: Driver;
};

function getConfig() {
  const uri = process.env.NEO4J_URI;
  const user = process.env.NEO4J_USER;
  const password = process.env.NEO4J_PASSWORD;
  if (!uri || !user || !password) return null;
  return { uri, user, password };
}

function getDriver(): Driver | null {
  const cfg = getConfig();
  if (!cfg) return null;

  if (!globalForGraph.neo4jDriver) {
    globalForGraph.neo4jDriver = neo4j.driver(
      cfg.uri,
      neo4j.auth.basic(cfg.user, cfg.password),
      {
        disableLosslessIntegers: true,
      },
    );
  }
  return globalForGraph.neo4jDriver;
}

async function runWrite(cypher: string, params: Record<string, unknown>) {
  const driver = getDriver();
  if (!driver) return;

  const session = driver.session();
  try {
    await session.run(cypher, params);
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[neo4j] write failed", err);
    }
  } finally {
    await session.close();
  }
}

async function runRead<T>(
  cypher: string,
  params: Record<string, unknown>,
): Promise<T[]> {
  const driver = getDriver();
  if (!driver) return [];

  const session = driver.session({ defaultAccessMode: neo4j.session.READ });
  try {
    const res = await session.run(cypher, params);
    return res.records.map((r) => r.toObject() as unknown as T);
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[neo4j] read failed", err);
    }
    return [];
  } finally {
    await session.close();
  }
}

function safeMetaJson(meta: unknown): string | null {
  if (meta == null) return null;
  try {
    const s = JSON.stringify(meta);
    return s.length > 2000 ? s.slice(0, 2000) : s;
  } catch {
    return null;
  }
}

type TargetLabel = "User" | "Post" | "Project" | "Space";

function labelToCypher(label: TargetLabel) {
  return label;
}

function isoDate(value: Date | string) {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toISOString();
}

export const graph = {
  async upsertUser(user: { id: string; username: string }) {
    await runWrite(
      "MERGE (u:User {id: $id}) SET u.username = $username",
      { id: user.id, username: user.username },
    );
  },

  async upsertSpace(space: { id: string; slug: string; name: string; type: string }) {
    await runWrite(
      "MERGE (s:Space {id: $id}) SET s.slug = $slug, s.name = $name, s.type = $type",
      { id: space.id, slug: space.slug, name: space.name, type: space.type },
    );
  },

  async upsertPost(post: { id: string; authorId: string; createdAt: Date | string }) {
    await runWrite(
      "MERGE (p:Post {id: $id}) SET p.createdAt = datetime($createdAt) MERGE (a:User {id: $authorId}) MERGE (a)-[:AUTHORED]->(p)",
      { id: post.id, authorId: post.authorId, createdAt: isoDate(post.createdAt) },
    );
  },

  async upsertProject(project: { id: string; ownerId: string; createdAt: Date | string }) {
    await runWrite(
      "MERGE (p:Project {id: $id}) SET p.createdAt = datetime($createdAt) MERGE (u:User {id: $ownerId}) MERGE (u)-[:AUTHORED]->(p)",
      { id: project.id, ownerId: project.ownerId, createdAt: isoDate(project.createdAt) },
    );
  },

  async logEvent(args: {
    userId: string;
    type:
      | "VIEW_FEED"
      | "VIEW_PROFILE"
      | "VIEW_POST"
      | "CREATE_POST"
      | "UPDATE_POST"
      | "DELETE_POST"
      | "LIKE_POST"
      | "UNLIKE_POST"
      | "COMMENT_POST"
      | "CREATE_PROJECT"
      | "UPDATE_PROJECT"
      | "LIKE_PROJECT"
      | "UNLIKE_PROJECT"
      | "COMMENT_PROJECT"
      | "FOLLOW_USER"
      | "UNFOLLOW_USER"
      | "FRIEND_ACCEPT";
    targetLabel?: TargetLabel;
    targetId?: string;
    delta?: number;
    meta?: unknown;
  }) {
    const metaJson = safeMetaJson(args.meta);
    const delta = Number.isFinite(args.delta) ? (args.delta as number) : 0;

    if (args.targetLabel && args.targetId) {
      const label = labelToCypher(args.targetLabel);
      await runWrite(
        `MERGE (u:User {id: $userId})
         MERGE (t:${label} {id: $targetId})
         CREATE (e:Event {id: randomUUID(), type: $type, ts: datetime(), meta: $meta})
         MERGE (u)-[:DID]->(e)
         MERGE (e)-[:ON]->(t)
         FOREACH (_ IN CASE WHEN $delta = 0 THEN [] ELSE [1] END |
           MERGE (u)-[r:INTERACTED_WITH]->(t)
           SET r.score = coalesce(r.score, 0) + $delta,
               r.lastAt = datetime(),
               r.count = coalesce(r.count, 0) + 1
         )`,
        { userId: args.userId, type: args.type, targetId: args.targetId, meta: metaJson, delta },
      );
      return;
    }

    await runWrite(
      "MERGE (u:User {id: $userId}) CREATE (e:Event {id: randomUUID(), type: $type, ts: datetime(), meta: $meta}) MERGE (u)-[:DID]->(e)",
      { userId: args.userId, type: args.type, meta: metaJson },
    );
  },

  async followUser(followerId: string, followingId: string) {
    await runWrite(
      "MERGE (a:User {id: $a}) MERGE (b:User {id: $b}) MERGE (a)-[:FOLLOWS]->(b)",
      { a: followerId, b: followingId },
    );
  },

  async unfollowUser(followerId: string, followingId: string) {
    await runWrite(
      "MATCH (a:User {id: $a})-[r:FOLLOWS]->(b:User {id: $b}) DELETE r",
      { a: followerId, b: followingId },
    );
  },

  async friend(aId: string, bId: string) {
    await runWrite(
      "MERGE (a:User {id: $a}) MERGE (b:User {id: $b}) MERGE (a)-[:FRIENDS_WITH]->(b) MERGE (b)-[:FRIENDS_WITH]->(a)",
      { a: aId, b: bId },
    );
  },

  async likePost(userId: string, postId: string) {
    await runWrite(
      "MERGE (u:User {id: $u}) MERGE (p:Post {id: $p}) MERGE (u)-[:LIKED]->(p)",
      { u: userId, p: postId },
    );
  },

  async unlikePost(userId: string, postId: string) {
    await runWrite(
      "MATCH (u:User {id: $u})-[r:LIKED]->(p:Post {id: $p}) DELETE r",
      { u: userId, p: postId },
    );
  },

  async commentPost(userId: string, postId: string) {
    await runWrite(
      "MERGE (u:User {id: $u}) MERGE (p:Post {id: $p}) MERGE (u)-[:COMMENTED]->(p)",
      { u: userId, p: postId },
    );
  },

  async likeProject(userId: string, projectId: string) {
    await runWrite(
      "MERGE (u:User {id: $u}) MERGE (p:Project {id: $p}) MERGE (u)-[:LIKED]->(p)",
      { u: userId, p: projectId },
    );
  },

  async unlikeProject(userId: string, projectId: string) {
    await runWrite(
      "MATCH (u:User {id: $u})-[r:LIKED]->(p:Project {id: $p}) DELETE r",
      { u: userId, p: projectId },
    );
  },

  async commentProject(userId: string, projectId: string) {
    await runWrite(
      "MERGE (u:User {id: $u}) MERGE (p:Project {id: $p}) MERGE (u)-[:COMMENTED]->(p)",
      { u: userId, p: projectId },
    );
  },

  async joinSpace(userId: string, spaceId: string) {
    await runWrite(
      "MERGE (u:User {id: $u}) MERGE (s:Space {id: $s}) MERGE (u)-[:MEMBER_OF]->(s)",
      { u: userId, s: spaceId },
    );
  },

  async followSpace(userId: string, spaceId: string) {
    await runWrite(
      "MERGE (u:User {id: $u}) MERGE (s:Space {id: $s}) MERGE (u)-[:FOLLOWS]->(s)",
      { u: userId, s: spaceId },
    );
  },

  async recommendPostIds(userId: string, limit = 25): Promise<string[]> {
    const cappedLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = await runRead<{ id: string; score: number }>(
      `MATCH (me:User {id: $me})
       CALL {
         WITH me
         MATCH (me)-[:FOLLOWS|:FRIENDS_WITH]->(u:User)-[:LIKED]->(p:Post)
         WHERE NOT (me)-[:LIKED]->(p)
         RETURN p.id AS id, 50 AS score
         UNION
         WITH me
         MATCH (me)-[:LIKED]->(:Post)<-[:LIKED]-(peer:User)-[:LIKED]->(p:Post)
         WHERE peer <> me AND NOT (me)-[:LIKED]->(p)
         RETURN p.id AS id, 30 AS score
         UNION
         WITH me
         MATCH (me)-[iw:INTERACTED_WITH]->(:Post)<-[:AUTHORED]-(author:User)-[:AUTHORED]->(p:Post)
         WHERE NOT (me)-[:INTERACTED_WITH]->(p)
         RETURN p.id AS id, 10 AS score
       }
       RETURN id, sum(score) AS score
       ORDER BY score DESC
       LIMIT toInteger($limit)`,
      { me: userId, limit: neo4j.int(cappedLimit) },
    );

    return rows.map((r) => r.id).filter(Boolean);
  },
};
