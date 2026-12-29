import { useState } from "react";
import {
  Paper,
  Title,
  Text,
  Button,
  Center,
  Stack,
  Divider,
  TextInput,
  PasswordInput,
  Group,
  Checkbox,
  LoadingOverlay,
  Notification,
  Space,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import {
  IconBrandGoogle,
  IconBrandWindows,
  IconMail,
  IconUser,
  IconLock,
  IconAlertCircle,
  IconCheck,
} from "@tabler/icons-react";
import { useAuth } from "../authContext";
import { NAME_MAX } from "../lib/names";
import { notifyError, notifySuccess } from "../lib/notify";

export default function SignOn() {
  const {
    redirectError,
    clearRedirectError,
    signinWith,
    signinWithEmail,
    signupWithEmail,
    sendResetEmail,
  } = useAuth();
  const [mode, setMode] = useState("signin"); // signin | signup | reset
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const shownNotice =
    notice || (redirectError ? { type: "error", message: redirectError.message } : null);

  const form = useForm({
    initialValues: { name: "", email: "", password: "", remember: true },
    validate: {
      email: (v) => (/^\S+@\S+$/.test(v) ? null : "Invalid email"),
      password: (v) =>
        mode === "reset" ? null : v.length >= 6 ? null : "Min 6 chars",
      name: (v) => (mode === "signup" ? (v.trim() ? null : "Required") : null),
    },
  });

  function clearNotice() {
    setNotice(null);
    clearRedirectError();
  }

  function changeMode(next) {
    clearNotice();
    form.clearErrors();
    setMode(next);
  }

  // After a successful sign-in the /signin route itself moves the user to /home.
  async function run(action) {
    clearNotice();
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setNotice({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit({ name, email, password, remember }) {
    return run(async () => {
      if (mode === "signin") {
        await signinWithEmail(email, password, remember);
      } else if (mode === "signup") {
        const { verificationSent } = await signupWithEmail(
          name.trim(),
          email,
          password,
          remember
        );
        if (verificationSent) {
          notifySuccess(`Account created. We sent a verification link to ${email}.`);
        } else {
          notifyError("Verification email not sent", {
            message: "Your account was created. Open your profile to send the email again.",
          });
        }
      } else {
        await sendResetEmail(email);
        changeMode("signin");
        setNotice({
          type: "success",
          message: "If that address has an account, a password reset email is on its way.",
        });
      }
    });
  }

  return (
    <Center
      style={{
        minHeight: "100vh",
        padding: "2rem",
        backgroundImage: "url('/martlet_icon.png')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        backgroundAttachment: "fixed",
      }}
    >
      <Paper
        radius="lg"
        p="lg"
        withBorder
        style={{
          width: 520,
          position: "relative",
          backdropFilter: "blur(8px)",
          background: "rgba(255,255,255,0.9)",
        }}
      >
        <LoadingOverlay visible={loading} />
        <Stack spacing="sm">
          <Title order={2} ta="center">
            {mode === "signin" && "Sign in"}
            {mode === "signup" && "Create account"}
            {mode === "reset" && "Reset password"}
          </Title>
          <Text ta="center" c="dimmed">
            Access BLADES
          </Text>

          {shownNotice && (
            <Notification
              icon={
                shownNotice.type === "error" ? <IconAlertCircle /> : <IconCheck />
              }
              color={shownNotice.type === "error" ? "red" : "teal"}
              withBorder
              onClose={clearNotice}
              closeButtonProps={{ "aria-label": "Dismiss" }}
              role={shownNotice.type === "error" ? "alert" : "status"}
            >
              {shownNotice.message}
            </Notification>
          )}

          <Button
            leftSection={<IconBrandGoogle size={18} />}
            variant="outline"
            radius="md"
            onClick={() => run(() => signinWith("Google", form.values.remember))}
            fullWidth
          >
            Continue with Google
          </Button>
          <Button
            leftSection={<IconBrandWindows size={18} />}
            variant="outline"
            radius="md"
            onClick={() => run(() => signinWith("Microsoft", form.values.remember))}
            fullWidth
          >
            Continue with Microsoft
          </Button>

          <Divider label="Or" labelPosition="center" />

          <form onSubmit={form.onSubmit(handleSubmit)} noValidate>
            <Stack>
              {mode === "signup" && (
                <TextInput
                  label="Full name"
                  placeholder="Your name"
                  maxLength={NAME_MAX}
                  icon={<IconUser size={14} />}
                  {...form.getInputProps("name")}
                />
              )}

              <TextInput
                required
                label="Email"
                placeholder="you@example.com"
                icon={<IconMail size={14} />}
                {...form.getInputProps("email")}
              />

              {mode !== "reset" && (
                <PasswordInput
                  required
                  label="Password"
                  placeholder="Password"
                  icon={<IconLock size={14} />}
                  {...form.getInputProps("password")}
                />
              )}

              {mode !== "reset" && (
                <Group justify="space-between" align="center">
                  <Checkbox
                    label="Remember me"
                    {...form.getInputProps("remember", { type: "checkbox" })}
                  />
                  {mode === "signin" && (
                    <Button
                      variant="subtle"
                      size="xs"
                      onClick={() => changeMode("reset")}
                    >
                      Forgot password?
                    </Button>
                  )}
                </Group>
              )}

              <Button type="submit" radius="md" fullWidth>
                {mode === "signin"
                  ? "Sign in"
                  : mode === "signup"
                  ? "Create account"
                  : "Send reset email"}
              </Button>

              <Group justify="space-between" gap="xs">
                {mode === "signin" ? (
                  <Text size="sm">
                    Don't have an account?{" "}
                    <Button
                      variant="subtle"
                      size="xs"
                      onClick={() => changeMode("signup")}
                    >
                      Sign up
                    </Button>
                  </Text>
                ) : mode === "signup" ? (
                  <Text size="sm">
                    Already have an account?{" "}
                    <Button
                      variant="subtle"
                      size="xs"
                      onClick={() => changeMode("signin")}
                    >
                      Sign in
                    </Button>
                  </Text>
                ) : (
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => changeMode("signin")}
                  >
                    Back to sign in
                  </Button>
                )}
              </Group>
            </Stack>
          </form>

          <Space h="xs" />

          <Text size="xs" c="dimmed" ta="center">
            By continuing you agree to my terms. Lol are you actually reading this?
          </Text>
        </Stack>
      </Paper>
    </Center>
  );
}
