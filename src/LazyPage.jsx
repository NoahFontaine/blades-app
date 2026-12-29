import { Component, Suspense } from "react";
import { Button, Center, Loader, Stack, Text } from "@mantine/core";

/**
 * Shows a loader while the code of a React.lazy component arrives. When it doesn't, for example because a
 * new version replaced the files this tab knows, only a reload helps.
 */
export default class LazyPage extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <Center mih={240} p="xl">
          <Stack align="center" gap="md" role="alert">
            <Text ta="center">This page couldn't be shown. Check your connection and reload.</Text>
            <Button onClick={() => window.location.reload()}>Reload</Button>
          </Stack>
        </Center>
      );
    }
    const loader = (
      <Center mih={240}>
        <Loader aria-label="Loading" />
      </Center>
    );
    return <Suspense fallback={loader}>{this.props.children}</Suspense>;
  }
}
