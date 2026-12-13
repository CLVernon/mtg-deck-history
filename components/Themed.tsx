import {
  Text as DefaultText,
  View as DefaultView,
  type TextProps as DefaultTextProps,
  type ViewProps as DefaultViewProps,
} from 'react-native';

import { useColorScheme } from './useColorScheme';

import Colors, { type ThemeColors } from '@/constants/Colors';

export function useTheme(): ThemeColors {
  const scheme = useColorScheme();
  return Colors[scheme];
}

export type TextProps = DefaultTextProps & { muted?: boolean };
export type ViewProps = DefaultViewProps;

export function Text({ style, muted, ...rest }: TextProps) {
  const theme = useTheme();
  return <DefaultText style={[{ color: muted ? theme.textSecondary : theme.text }, style]} {...rest} />;
}

export function View({ style, ...rest }: ViewProps) {
  const theme = useTheme();
  return <DefaultView style={[{ backgroundColor: theme.background }, style]} {...rest} />;
}
