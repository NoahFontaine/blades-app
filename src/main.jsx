import React from 'react';
import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/notifications/styles.css';
import ReactDOM from 'react-dom/client';
import { MantineProvider, createTheme } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import App from './App';
import { captureProviderCallback } from './lib/providerCallback';

const theme = createTheme({
  fontFamily: 'Poppins, Inter, sans-serif',
  headings: { fontFamily: 'Poppins, Inter, sans-serif' },
  primaryColor: 'blue',
  defaultRadius: 'xl',
});

// Before anything else can read the address or send it to another site
captureProviderCallback();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <MantineProvider theme={theme}>
      <Notifications position="bottom-right" />
      <App />
    </MantineProvider>
  </React.StrictMode>,
);
