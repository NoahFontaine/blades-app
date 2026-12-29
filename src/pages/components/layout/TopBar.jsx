import { useState } from "react";
import {
  Box,
  UnstyledButton,
  useMantineTheme,
  Menu,
  Avatar,
  Divider,
  Image,
  rem,
} from "@mantine/core";
import { IconLogout, IconUser, IconUsers } from "@tabler/icons-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../authContext";
import { useProfile } from "../../../profileContext";
import ManageMembers from "./ManageMembers";
import ProfileModal from "./ProfileModal";

function initialsFromUser(u) {
  const name = u?.name?.trim();
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  const email = u?.email;
  if (email) {
    const handle = email.split("@")[0];
    const parts = handle.split(/[.\-_]+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return "?";
}

export default function TopBar({ logoSize = 108 }) {
  const navigate = useNavigate();
  const theme = useMantineTheme();
  const [profileOpen, setProfileOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const { signout } = useAuth();
  const { profile, isCoach } = useProfile();
  const initials = initialsFromUser(profile);

  return (
    <>
      {/* Left logo */}
      <Box
        style={{
          position: "absolute",
          top: 12,
          left: 20,
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          cursor: "pointer",
        }}
        onClick={() => navigate("/home")}
        title="Home"
      >
        <Image
          src="/martlet_icon_transparent.png"
          alt="Martlet"
          w={logoSize}
          h={logoSize}
        />
      </Box>

      {/* Right user menu */}
      <Box
        style={{
          position: "absolute",
            top: 12,
            right: 14,
            zIndex: 10,
        }}
      >
        <Menu width={190} position="left-end" radius="lg" shadow="sm" withinPortal>
          <Menu.Target>
            <UnstyledButton
              aria-label="Account menu"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.4rem 0.4rem",
                background: "white",
                borderRadius: 999,
                cursor: "pointer",
                transition: "background-color 120ms,border-color 120ms",
              }}
              onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor = theme.colors.gray[2])
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor = "white")
              }
            >
              <Avatar
                radius="xl"
                size={38}
                color="gray"
                style={{ fontSize: rem(14), fontWeight: 600 }}
              >
                {initials}
              </Avatar>
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>Account</Menu.Label>
            <Menu.Item
              leftSection={<IconUser size={16} />}
              onClick={() => setProfileOpen(true)}
            >
              Profile
            </Menu.Item>
            {isCoach && (
              <Menu.Item
                leftSection={<IconUsers size={16} />}
                onClick={() => setMembersOpen(true)}
              >
                Manage members
              </Menu.Item>
            )}
            <Divider />
            <Menu.Item
              color="red"
              leftSection={<IconLogout size={16} />}
              onClick={signout}
            >
              Sign out
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Box>

      <ProfileModal
        opened={profileOpen}
        onClose={() => setProfileOpen(false)}
        initials={initials}
      />
      {isCoach && <ManageMembers opened={membersOpen} onClose={() => setMembersOpen(false)} />}
    </>
  );
}
