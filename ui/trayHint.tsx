// 首次关闭窗口时的托盘提示：说明窗口会收进托盘，并让用户选择最小化或退出。
import { signal, View } from "nsh";
import { Button, Dialog } from "./omarchy";
import { t } from "./i18n";

export type TrayHintChoice = "hide" | "quit" | "dismiss";

const visible = signal(false);

let pending:
  | {
      id: number;
      resolve: (choice: TrayHintChoice) => void;
    }
  | null = null;
let nextId = 0;

/** 询问一次；Escape / 点背景以外的方式关闭按“留在当前窗口”处理。 */
export function askTrayHint(): Promise<TrayHintChoice> {
  pending?.resolve("dismiss");

  return new Promise((resolve) => {
    pending = { id: ++nextId, resolve };
    visible.set(true);
  });
}

function settle(choice: TrayHintChoice) {
  const current = pending;

  if (!current) {
    return;
  }

  pending = null;
  visible.set(false);
  current.resolve(choice);
}

export function TrayHintHost() {
  return (
    <If when={visible()}>
      <Dialog
        title={t("trayHint.title")}
        description={t("trayHint.desc")}
        open={visible()}
        // 点遮罩、Escape 或“最小化”才关；点遮罩/Escape 留在当前窗口。
        closeOnBackdropPress={true}
        onOpenChange={(event) => {
          if (!event.open) {
            settle("dismiss");
          }
        }}
        footer={
          <View class="flex-row justify-end gap-2">
            <Button
              label={t("trayHint.minimize")}
              variant="primary"
              onPress={() => settle("hide")}
            />
            <Button
              label={t("trayHint.quit")}
              variant="ghost"
              onPress={() => settle("quit")}
            />
          </View>
        }
      />
    </If>
  );
}
