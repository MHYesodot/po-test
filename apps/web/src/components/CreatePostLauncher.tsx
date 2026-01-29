"use client";

import { CreatePostWidget } from "@/components/CreatePostWidget";

type Me = {
  username: string;
  name: string | null;
  avatarUrl: string | null;
};

type Props = {
  me: Me;
  createPostAction: (formData: FormData) => Promise<void>;
};

export function CreatePostLauncher({ me, createPostAction }: Props) {
  return (
    <CreatePostWidget
      me={me}
      createPostAction={createPostAction}
      showInline={false}
      listenForOpenEvent
      formId="create-post-form-launcher"
    />
  );
}
