const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type RewardKid = "Edwin" | "Aimie";
type RewardScope = RewardKid | "both";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const body = await request.json();
    const action = body?.action;
    const databaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!databaseUrl || !serviceRoleKey || !anonKey) {
      return json({ error: "Supabase credentials are not configured." }, 500);
    }

    const user = await authenticatedUser(
      databaseUrl,
      anonKey,
      request.headers.get("authorization"),
    );
    if (user instanceof Response) return user;
    const headers = {
      apikey: serviceRoleKey,
      authorization: `Bearer ${serviceRoleKey}`,
    };

    if (action === "dashboard") {
      const [kids, rewards, ledger, purchases] = await Promise.all([
        databaseGet(
          databaseUrl,
          headers,
          "/rest/v1/family_reward_kids?select=kid,points_balance&order=kid",
        ),
        databaseGet(
          databaseUrl,
          headers,
          "/rest/v1/family_rewards?select=id,title,description,cost_points,kid_scope,image_url,is_active,created_at&order=created_at.desc",
        ),
        databaseGet(
          databaseUrl,
          headers,
          "/rest/v1/family_reward_points_ledger?select=id,kid,points_delta,reason,created_at&order=created_at.desc&limit=30",
        ),
        databaseGet(
          databaseUrl,
          headers,
          "/rest/v1/family_reward_purchases?select=id,reward_title,kid,cost_points,purchased_at&order=purchased_at.desc&limit=20",
        ),
      ]);
      return json({ kids, rewards, ledger, purchases });
    }

    if (action === "award-points") {
      const adminError = await verifyAdminCode(
        body.adminCode,
        user.id,
        databaseUrl,
        headers,
      );
      if (adminError) return adminError;
      if (
        !isKid(body.kid) || !Number.isInteger(body.points) || body.points < 1 ||
        body.points > 10000 ||
        typeof body.reason !== "string" || body.reason.trim().length < 1 ||
        body.reason.length > 240
      ) {
        return json({
          error:
            "Choose a child, enter 1–10000 points, and add a short reason.",
        }, 400);
      }
      const result = await databasePost(
        databaseUrl,
        headers,
        "/rest/v1/rpc/add_family_reward_points",
        {
          p_kid: body.kid,
          p_points: body.points,
          p_reason: body.reason.trim(),
          p_user_id: user.id,
        },
      );
      return json({ kid: body.kid, pointsBalance: result });
    }

    if (action === "remove-points") {
      const adminError = await verifyAdminCode(
        body.adminCode,
        user.id,
        databaseUrl,
        headers,
      );
      if (adminError) return adminError;
      if (
        !isKid(body.kid) || !Number.isInteger(body.points) ||
        body.points < 1 || body.points > 10000 ||
        typeof body.reason !== "string" || body.reason.trim().length < 1 ||
        body.reason.length > 240
      ) {
        return json({
          error:
            "Choose a child, enter 1–10000 points, and add a short reason.",
        }, 400);
      }
      const result = await databasePost(
        databaseUrl,
        headers,
        "/rest/v1/rpc/remove_family_reward_points",
        {
          p_kid: body.kid,
          p_points: body.points,
          p_reason: body.reason.trim(),
          p_user_id: user.id,
        },
      );
      return json({ kid: body.kid, pointsBalance: result });
    }

    if (action === "create-reward") {
      const adminError = await verifyAdminCode(
        body.adminCode,
        user.id,
        databaseUrl,
        headers,
      );
      if (adminError) return adminError;
      if (
        typeof body.title !== "string" || body.title.trim().length < 1 ||
        body.title.trim().length > 120 ||
        !Number.isInteger(body.costPoints) || body.costPoints < 1 ||
        body.costPoints > 100000 ||
        !isRewardScope(body.kidScope) ||
        (body.description != null &&
          (typeof body.description !== "string" ||
            body.description.length > 500))
      ) {
        return json({
          error:
            "Enter a title, a positive points cost, a child, and a description of at most 500 characters.",
        }, 400);
      }

      let imageUrl: string | null = null;
      let uploadedPath: string | null = null;
      if (body.imageData != null) {
        const upload = await uploadRewardImage(
          databaseUrl,
          headers,
          body.imageData,
          body.imageType,
        );
        if (upload instanceof Response) return upload;
        imageUrl = upload.url;
        uploadedPath = upload.path;
      } else if (body.imageUrl != null && body.imageUrl !== "") {
        if (typeof body.imageUrl !== "string" || body.imageUrl.length > 2048) {
          return json({ error: "Image URL is too long." }, 400);
        }
        try {
          const parsed = new URL(body.imageUrl);
          if (parsed.protocol !== "https:") {
            return json({ error: "Image URLs must use HTTPS." }, 400);
          }
          imageUrl = parsed.href;
        } catch {
          return json({ error: "Enter a valid HTTPS image URL." }, 400);
        }
      }

      const result = await databaseInsert(
        databaseUrl,
        headers,
        "/rest/v1/family_rewards",
        {
          title: body.title.trim(),
          description: typeof body.description === "string"
            ? body.description.trim() || null
            : null,
          cost_points: body.costPoints,
          kid_scope: body.kidScope,
          image_url: imageUrl,
          created_by: user.id,
        },
      );
      if (result instanceof Response) {
        if (uploadedPath) {
          await deleteRewardImage(databaseUrl, headers, uploadedPath);
        }
        return result;
      }
      return json(result, 201);
    }

    if (action === "archive-reward" || action === "delete-reward") {
      const adminError = await verifyAdminCode(
        body.adminCode,
        user.id,
        databaseUrl,
        headers,
      );
      if (adminError) return adminError;
      if (
        typeof body.rewardId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(body.rewardId)
      ) {
        return json({ error: "Invalid reward." }, 400);
      }
      const response = await fetch(
        new URL(
          `/rest/v1/family_rewards?id=eq.${
            encodeURIComponent(body.rewardId)
          }&is_active=eq.true`,
          databaseUrl,
        ),
        {
          method: "PATCH",
          headers: {
            ...headers,
            "content-type": "application/json",
            prefer: "return=minimal",
          },
          body: JSON.stringify({ is_active: false }),
        },
      );
      if (!response.ok) {
        return json(
          { error: `Could not archive reward (${response.status}).` },
          502,
        );
      }
      return json({ archived: true });
    }

    if (action === "redeem-reward") {
      if (
        typeof body.rewardId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(body.rewardId) || !isKid(body.kid)
      ) {
        return json({ error: "Choose a reward and a child." }, 400);
      }
      const result = await databasePost(
        databaseUrl,
        headers,
        "/rest/v1/rpc/redeem_family_reward",
        {
          p_reward_id: body.rewardId,
          p_kid: body.kid,
          p_user_id: user.id,
        },
      );
      return json(result);
    }

    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "Unexpected error.",
    }, 500);
  }
});

async function authenticatedUser(
  databaseUrl: string,
  anonKey: string,
  authorization: string | null,
): Promise<{ id: string } | Response> {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return json({ error: "Please sign in to use family rewards." }, 401);
  }
  const response = await fetch(new URL("/auth/v1/user", databaseUrl), {
    headers: { apikey: anonKey, authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    return json(
      { error: "Your session has expired. Please sign in again." },
      401,
    );
  }
  const user = await response.json();
  if (typeof user?.id !== "string") {
    return json({ error: "Could not verify your account." }, 401);
  }
  return { id: user.id };
}

async function verifyAdminCode(
  code: unknown,
  userId: string,
  databaseUrl: string,
  headers: Record<string, string>,
): Promise<Response | null> {
  const expected = Deno.env.get("FAMILY_REWARDS_ADMIN_CODE");
  if (!expected) {
    return json({
      error: "The family rewards verification code is not configured.",
    }, 500);
  }
  const locked = await databasePost(
    databaseUrl,
    headers,
    "/rest/v1/rpc/family_rewards_admin_locked",
    { p_user_id: userId },
  );
  if (locked === true) {
    return json(
      { error: "Too many incorrect codes. Try again in 15 minutes." },
      429,
    );
  }
  if (typeof code !== "string" || code !== expected) {
    const newlyLocked = await databasePost(
      databaseUrl,
      headers,
      "/rest/v1/rpc/record_family_rewards_admin_attempt",
      { p_user_id: userId, p_success: false },
    );
    return newlyLocked === true
      ? json(
        { error: "Too many incorrect codes. Try again in 15 minutes." },
        429,
      )
      : json({ error: "The parent verification code is incorrect." }, 403);
  }
  await databasePost(
    databaseUrl,
    headers,
    "/rest/v1/rpc/record_family_rewards_admin_attempt",
    { p_user_id: userId, p_success: true },
  );
  return null;
}

async function uploadRewardImage(
  databaseUrl: string,
  headers: Record<string, string>,
  imageData: unknown,
  imageType: unknown,
): Promise<{ url: string; path: string } | Response> {
  if (
    typeof imageData !== "string" || typeof imageType !== "string" ||
    !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
      imageType,
    ) ||
    imageData.length > 7_000_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(imageData)
  ) {
    return json({
      error: "Choose a JPG, PNG, WebP, or GIF image no larger than 5 MB.",
    }, 400);
  }
  let bytes: Uint8Array;
  try {
    const binary = atob(imageData);
    if (!binary.length || binary.length > 5 * 1024 * 1024) {
      return json({ error: "Images must be no larger than 5 MB." }, 400);
    }
    bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return json({ error: "The selected image could not be read." }, 400);
  }

  const extension = ({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  } as const)[
    imageType as "image/jpeg" | "image/png" | "image/webp" | "image/gif"
  ];
  const path = `${crypto.randomUUID()}.${extension}`;
  const uploadBody = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(uploadBody).set(bytes);
  const uploadResponse = await fetch(
    new URL(`/storage/v1/object/family-reward-images/${path}`, databaseUrl),
    {
      method: "POST",
      headers: {
        ...headers,
        "content-type": imageType,
        "cache-control": "31536000",
        "x-upsert": "false",
      },
      body: uploadBody,
    },
  );
  if (!uploadResponse.ok) {
    return json(
      { error: `Image upload failed (${uploadResponse.status}).` },
      502,
    );
  }
  return {
    path,
    url: new URL(
      `/storage/v1/object/public/family-reward-images/${path}`,
      databaseUrl,
    ).href,
  };
}

async function deleteRewardImage(
  databaseUrl: string,
  headers: Record<string, string>,
  path: string,
) {
  await fetch(new URL("/storage/v1/object/family-reward-images", databaseUrl), {
    method: "DELETE",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ prefixes: [path] }),
  });
}

async function databaseGet(
  databaseUrl: string,
  headers: Record<string, string>,
  path: string,
) {
  const response = await fetch(new URL(path, databaseUrl), { headers });
  if (!response.ok) {
    throw new Error(
      `Could not load family rewards (${response.status}): ${
        (await response.text()).slice(0, 200)
      }`,
    );
  }
  return await response.json();
}

async function databasePost(
  databaseUrl: string,
  headers: Record<string, string>,
  path: string,
  body: unknown,
) {
  const response = await fetch(new URL(path, databaseUrl), {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `Family reward request failed (${response.status}): ${
        (await response.text()).slice(0, 240)
      }`,
    );
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function databaseInsert(
  databaseUrl: string,
  headers: Record<string, string>,
  path: string,
  body: unknown,
): Promise<unknown | Response> {
  const response = await fetch(new URL(path, databaseUrl), {
    method: "POST",
    headers: {
      ...headers,
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    return json({
      error: `Could not save reward (${response.status}): ${
        (await response.text()).slice(0, 200)
      }`,
    }, 502);
  }
  const result = await response.json();
  return Array.isArray(result) ? result[0] : result;
}

function isKid(value: unknown): value is RewardKid {
  return value === "Edwin" || value === "Aimie";
}

function isRewardScope(value: unknown): value is RewardScope {
  return isKid(value) || value === "both";
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...corsHeaders, "content-type": "application/json" },
  });
}
