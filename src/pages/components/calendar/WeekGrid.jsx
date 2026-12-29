import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Group, ScrollArea, Text, Tooltip, useMantineTheme } from "@mantine/core";
import { describeTime, layoutDay, overlapsDay } from "../../../lib/calendarEvents";
import { toPlainDate } from "../../../lib/dates";
import { appearance, canEdit, canHide } from "./appearance";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const HOUR_HEIGHT = 48; // px
const COLUMNS = "80px repeat(7, 1fr)";
const toPx = (minutes) => (minutes / 60) * HOUR_HEIGHT;

function minutesAt(clientY, column) {
  const y = clientY - column.getBoundingClientRect().top;
  const minutes = Math.round(((y / HOUR_HEIGHT) * 60) / 15) * 15;
  return Math.min(Math.max(0, minutes), 1440);
}

function dragRange({ from, to }) {
  const start = Math.min(from, to, 1440 - 15);
  // A plain click selects half an hour.
  return { start, end: from === to ? Math.min(start + 30, 1440) : Math.max(from, to) };
}

/**
 * `onCreate(day, startMinute, endMinute)` is called after dragging over empty time;
 * without it dragging is off. `onHide` is called for the user's own synced events.
 */
export default function WeekGrid({
  days,
  events,
  myId,
  selectedDate,
  onSelectDay,
  onEdit,
  onHide,
  onCreate,
}) {
  const theme = useMantineTheme();
  const [drag, setDrag] = useState(null); // {dayIdx, from, to} in minutes
  const columns = useRef([]);
  const today = toPlainDate(new Date());
  const selected = toPlainDate(selectedDate);

  const layouts = useMemo(
    () =>
      days.map((day) => ({
        allDay: events.filter((event) => event.allDay && overlapsDay(event, day)),
        timed: layoutDay(events, day),
      })),
    [days, events]
  );

  useEffect(() => {
    if (!drag) return;
    const onMove = (e) => setDrag({ ...drag, to: minutesAt(e.clientY, columns.current[drag.dayIdx]) });
    const onUp = () => {
      const { start, end } = dragRange(drag);
      setDrag(null);
      onCreate(days[drag.dayIdx], start, end);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [drag, days, onCreate]);

  const cursor = (event) => (canEdit(event, myId) || canHide(event, myId) ? "pointer" : "default");
  const open = (event) => (e) => {
    e.stopPropagation();
    if (canEdit(event, myId)) onEdit(event);
    else if (canHide(event, myId)) onHide(event);
  };

  return (
    <>
      {/* Week headers (Mon..Sun) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: COLUMNS,
          borderBottom: `1px solid ${theme.colors.gray[3]}`,
          marginBottom: 4,
        }}
      >
        <div />
        {days.map((day, i) => {
          const key = toPlainDate(day);
          const isToday = key === today;
          return (
            <div
              key={key}
              onClick={() => onSelectDay(day)}
              style={{
                padding: "4px 6px",
                cursor: "pointer",
                background: key === selected ? theme.colors.blue[0] : "transparent",
                borderRadius: 6,
                position: "relative",
                minWidth: 0,
              }}
            >
              <Group gap={6} justify="space-between">
                <Text size="xs" fw={600} c={isToday ? "red" : "dark"} style={{ lineHeight: 1.1 }}>
                  {day.toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}
                </Text>
                {isToday && (
                  <Badge size="xs" variant="filled" color="red" radius="sm" style={{ fontSize: 9 }}>
                    Today
                  </Badge>
                )}
              </Group>
              {layouts[i].allDay.length > 0 && (
                <Group gap={4} mt={4} wrap="wrap">
                  {layouts[i].allDay.map((event) => {
                    const { color, title } = appearance(event, myId);
                    return (
                      <Badge
                        key={event.id}
                        size="xs"
                        radius="sm"
                        variant="light"
                        color={color}
                        title={title}
                        style={{ cursor: cursor(event), maxWidth: "100%" }}
                        onClick={open(event)}
                      >
                        {title}
                      </Badge>
                    );
                  })}
                </Group>
              )}
            </div>
          );
        })}
      </div>

      {/* Time grid with drag-to-create */}
      <ScrollArea style={{ height: 600 }}>
        <div style={{ position: "relative", display: "grid", gridTemplateColumns: COLUMNS }}>
          <div style={{ position: "relative", borderRight: `1px solid ${theme.colors.gray[3]}` }}>
            {HOURS.map((h) => (
              <div
                key={h}
                style={{
                  height: HOUR_HEIGHT,
                  boxSizing: "border-box",
                  padding: "2px 4px",
                  fontSize: 11,
                  color: theme.colors.gray[6],
                }}
              >
                {`${String(h).padStart(2, "0")}:00`}
              </div>
            ))}
          </div>

          {days.map((day, dayIdx) => {
            const key = toPlainDate(day);
            const range = drag?.dayIdx === dayIdx ? dragRange(drag) : null;
            return (
              <div
                key={key}
                ref={(el) => {
                  columns.current[dayIdx] = el;
                }}
                data-cal-day={key}
                onMouseDown={(e) => {
                  if (!onCreate || e.button !== 0 || e.target.closest(".cal-ev")) return;
                  const at = minutesAt(e.clientY, e.currentTarget);
                  setDrag({ dayIdx, from: at, to: at });
                }}
                onClick={() => !onCreate && onSelectDay(day)}
                style={{
                  position: "relative",
                  borderRight: dayIdx < 6 ? `1px solid ${theme.colors.gray[3]}` : "none",
                  background: key === selected ? theme.colors.blue[0] : "transparent",
                  userSelect: "none",
                  height: HOUR_HEIGHT * 24,
                  minWidth: 0,
                }}
              >
                {HOURS.map((h) => (
                  <div
                    key={h}
                    style={{
                      position: "relative",
                      height: HOUR_HEIGHT,
                      boxSizing: "border-box",
                      borderTop: `1px solid ${theme.colors.gray[h === 0 ? 3 : 2]}`,
                    }}
                  />
                ))}

                {layouts[dayIdx].timed.map(({ event, top, bottom, lane, laneCount }) => {
                  const { color, title } = appearance(event, myId);
                  return (
                    <Tooltip key={event.id} label={`${title}, ${describeTime(event)}`} withArrow>
                      <div
                        className="cal-ev"
                        onClick={open(event)}
                        style={{
                          position: "absolute",
                          top: toPx(top),
                          left: `${(lane / laneCount) * 100}%`,
                          width: `${100 / laneCount}%`,
                          height: toPx(bottom - top) - 2,
                          background: theme.colors[color][color === "gray" ? 6 : 5],
                          color: "white",
                          fontSize: 11,
                          borderRadius: 6,
                          padding: "4px 6px",
                          boxSizing: "border-box",
                          overflow: "hidden",
                          cursor: cursor(event),
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 600,
                            lineHeight: 1.1,
                            flexShrink: 0, // the name matters more than the time in a small block
                            textOverflow: "ellipsis",
                            overflow: "hidden",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {title}
                        </span>
                        <span style={{ opacity: 0.85, whiteSpace: "nowrap" }}>{describeTime(event)}</span>
                      </div>
                    </Tooltip>
                  );
                })}

                {range && (
                  <div
                    style={{
                      position: "absolute",
                      top: toPx(range.start),
                      left: 2,
                      right: 2,
                      height: toPx(range.end - range.start),
                      background: theme.colors.blue[4],
                      opacity: 0.35,
                      border: `1px solid ${theme.colors.blue[6]}`,
                      borderRadius: 6,
                      pointerEvents: "none",
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </>
  );
}
