// 后台任务完成时的系统通知：只有主窗口不可见时才发，避免和页内 Toast 重复。
import { Notifications } from "nsh";
import { Window } from "nsh/desktop";

const RESULT_ID = "scoopdeck-task";

let permission: Promise<boolean> | null = null;

function allowed(): Promise<boolean> {
  permission ??= (async () => {
    try {
      let state = await Notifications.permission();

      if (state === "default") {
        state = await Notifications.requestPermission();
      }

      return state === "granted";
    } catch {
      return false;
    }
  })();

  return permission;
}

/** 任务入队时调用一次：趁用户正在操作时取得通知权限。 */
export function prepareNotifications() {
  if (permission === null) {
    void allowed();
  }
}

async function show(text: string) {
  try {
    if (!(await allowed())) {
      return;
    }

    await Notifications.show({
      id: RESULT_ID,
      title: "ScoopDeck",
      body: text,
    });
  } catch {
    // 通知不可用不影响任务结果。
  }
}

/** 窗口隐藏或最小化时发一条系统通知；前台时什么也不做。 */
export function notifyBackground(text: string) {
  try {
    const state = Window.get("main")?.state() ?? null;

    if (!state || state.visible) {
      return;
    }
  } catch {
    return;
  }

  void show(text);
}

/** 点按系统通知时把主窗口带回前台。 */
export function listenNotificationPress(onPress: () => void): () => void {
  try {
    return Notifications.on("press", onPress);
  } catch {
    return () => {};
  }
}
