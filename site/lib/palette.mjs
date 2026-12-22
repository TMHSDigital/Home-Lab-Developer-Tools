/** The manual is printed in two colors: dark blue ink and yellow. */
export const light = { "paper": "#fff", "ink": "#232c66", "text": "#20264a", "soft": "#565d85", "rule": "#b9bfdc", "wash": "#eef0f9", "spot": "#ffd52e", "spot-ink": "#20264a", "a": "#fff", "b": "#eceffa", "c": "#dadff2", "d": "#8791c0", "e": "#6671ab", "link": "#2a3cb0", "mark": "#fff0a8", "hole": "#232c66" };
export const dark = { "paper": "#191e3d", "ink": "#cfd6ff", "text": "#e6e9fb", "soft": "#a5aedb", "rule": "#434c82", "wash": "#222850", "spot": "#e9bd1c", "spot-ink": "#191e3d", "a": "#2b3364", "b": "#232a55", "c": "#1e2449", "d": "#56619f", "e": "#414b86", "link": "#b4c0ff", "mark": "#4d4720", "hole": "#0f132b" };
export const vars = (p) => Object.entries(p).map(([k, v]) => `--${k}:${v}`).join(";");
