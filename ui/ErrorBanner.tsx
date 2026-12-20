import { Clipboard, computed, Scroll, signal, Text, View } from "nsh";
import { Button } from "./omarchy";
import { useDeck } from "./deck";
import { errorTitle, parseError } from "./errors";
import { t } from "./i18n";

/**
 * 操作失败的浮动提示：顶部居中，不挤占页面布局。
 * 后端错误码映射成本地化标题，原始 Scoop 输出保留在可展开/复制的详情里。
 */
export function ErrorToast() {
  const { error, notify } = useDeck();
  // 记的是“为哪条错误展开的”：错误一变就自动回到折叠态，不需要在 effect 里写信号。
  const expandedFor = signal<string | null>(null);
  const expanded = computed(
    () => error() !== null && expandedFor() === error(),
  );
  const parsed = computed(() => parseError(error() ?? ""));
  const title = computed(() => errorTitle(parsed().code));
  const detail = computed(() => parsed().detail);
  const headline = computed(() => {
    const label = title();
    const raw = detail();

    if (label === "") {
      return raw;
    }

    return raw === "" ? label : `${label} · ${raw}`;
  });
  const copyText = computed(() => {
    const label = title();
    const raw = detail();

    return label && raw ? `${label}\n${raw}` : label || raw;
  });

  return (
    <If when={error()}>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }}
      >
        {/* 点面板外面关闭；面板本身设为 pointer-events:auto，避免误关。 */}
        <View
          class="bg-transparent"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
          }}
          onPress={() => {
            expandedFor.set(null);
            error.set(null);
          }}
        />
        <View
          style={{
            position: "absolute",
            top: 60,
            left: 0,
            right: 0,
            pointerEvents: "none",
          }}
          class="items-center px-4"
        >
          <View
            style={{ pointerEvents: "auto" }}
            class={`relative flex w-full max-w-[720px] flex-col overflow-hidden rounded-(--radius) border border-destructive/40 bg-background shadow-lg ${
              expanded() ? "p-3" : "px-3 py-2"
            }`}
          >
            <If when={!expanded()}>
              <View
                style={{ cursor: "pointer" }}
                class="w-full flex-row items-center gap-2"
                onPress={() => expandedFor.set(error())}
              >
                <Text
                  class="min-w-0 flex-1 text-sm text-destructive whitespace-normal"
                  style={{ numberOfLines: 1 }}
                >
                  {headline()}
                </Text>
                <Text class="shrink-0 text-xs text-muted-foreground">
                  {t("error.expand")}
                </Text>
              </View>
            </If>
            <If when={expanded()}>
              <View class="gap-1">
                <If when={title() !== ""}>
                  <Text class="text-sm font-semibold text-destructive">
                    {title()}
                  </Text>
                </If>
                <Scroll
                  class="w-full"
                  style={{ maxHeight: 220 }}
                  contentStyle={{ paddingRight: 0 }}
                >
                  <Text class="text-sm text-destructive whitespace-normal">
                    {detail() || title()}
                  </Text>
                </Scroll>
              </View>
            </If>
            {/* 操作按钮常驻，不依赖 hover；展开后也不会盖住滚动区域。 */}
            <If when={expanded()}>
              <View class="mt-2 flex-row items-center justify-end gap-1 border-t border-border pt-2">
                <Button
                  label={t("common.copy")}
                  size="small"
                  variant="ghost"
                  onPress={() => {
                    void Clipboard.writeText(copyText());
                    notify(t("error.copied"));
                  }}
                />
                <Button
                  label={t("error.collapse")}
                  size="small"
                  variant="ghost"
                  onPress={() => expandedFor.set(null)}
                />
                <Button
                  label={t("error.close")}
                  size="small"
                  variant="ghost"
                  onPress={() => {
                    expandedFor.set(null);
                    error.set(null);
                  }}
                />
              </View>
            </If>
          </View>
        </View>
      </View>
    </If>
  );
}
