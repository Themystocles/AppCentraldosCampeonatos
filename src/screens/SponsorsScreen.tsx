import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { ImagePickerAsset } from 'expo-image-picker';

import { ProtectedAdminRoute } from '@src/components/auth/ProtectedAdminRoute';
import { SectionCard, StatusMessage, useFormStyles } from '@src/components/layout/AdminPage';
import { useAppTheme } from '@src/contexts/ThemeContext';
import { useSponsors } from '@src/hooks/useSponsors';
import {
  createSponsor,
  deleteSponsor,
  getSponsorImageUrl,
  removeSponsorImage,
  updateSponsor,
  uploadSponsorImage,
} from '@src/repositories/sponsorRepository';
import type { Sponsor, SponsorInput } from '@src/types/sponsor';
import { getErrorMessage } from '@src/utils/errors';

export default function SponsorsScreen() {
  return (
    <ProtectedAdminRoute
      title="Patrocinadores"
      description="Gerencie as marcas que apoiam seus campeonatos e aparecem na página inicial."
      renderContent={(ownerId) => <SponsorManager ownerId={ownerId} />}
    />
  );
}

function SponsorManager({ ownerId }: { ownerId: string }) {
  const { theme } = useAppTheme();
  const formStyles = useFormStyles();
  const { sponsors, loading, error, refresh } = useSponsors(ownerId);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [imageAsset, setImageAsset] = useState<ImagePickerAsset | null>(null);
  const [editingSponsor, setEditingSponsor] = useState<Sponsor | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function resetForm() {
    setName('');
    setDescription('');
    setWebsiteUrl('');
    setIsActive(true);
    setImageAsset(null);
    setEditingSponsor(null);
    setFormError(null);
  }

  function startEdit(sponsor: Sponsor) {
    setEditingSponsor(sponsor);
    setName(sponsor.name);
    setDescription(sponsor.description ?? '');
    setWebsiteUrl(sponsor.website_url ?? '');
    setIsActive(sponsor.is_active);
    setImageAsset(null);
    setConfirmDeleteId(null);
    setFormError(null);
  }

  async function chooseImage() {
    setFormError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.85,
      });
      if (!result.canceled) {
        setImageAsset(result.assets[0]);
      }
    } catch (pickerError) {
      setFormError(getErrorMessage(pickerError, 'Não foi possível abrir suas fotos.'));
    }
  }

  async function saveSponsor() {
    const trimmedName = name.trim();
    const trimmedUrl = websiteUrl.trim();
    if (!trimmedName) {
      setFormError('Informe o nome do patrocinador.');
      return;
    }
    if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
      setFormError('Informe um link válido começando com https:// ou http://.');
      return;
    }
    if (!editingSponsor && !imageAsset) {
      setFormError('Adicione uma imagem para o patrocinador.');
      return;
    }

    setBusy(true);
    setFormError(null);
    let uploadedPath: string | null = null;
    try {
      if (imageAsset) {
        uploadedPath = await uploadSponsorImage(ownerId, imageAsset);
      }
      const input: SponsorInput = {
        name: trimmedName,
        description: description.trim() || null,
        website_url: trimmedUrl || null,
        image_path: uploadedPath ?? editingSponsor?.image_path ?? '',
        is_active: isActive,
      };

      if (editingSponsor) {
        await updateSponsor(ownerId, editingSponsor.id, input);
      } else {
        await createSponsor(ownerId, input);
      }
      await refresh();
      resetForm();

      if (uploadedPath && editingSponsor?.image_path) {
        try {
          await removeSponsorImage(editingSponsor.image_path);
        } catch (removeError) {
          setFormError(
            `Patrocinador salvo, mas não foi possível remover a imagem anterior: ${getErrorMessage(
              removeError,
              'erro desconhecido'
            )}`
          );
        }
      }
      setConfirmDeleteId(null);
    } catch (saveError) {
      if (uploadedPath) {
        try {
          await removeSponsorImage(uploadedPath);
        } catch (cleanupError) {
          setFormError(
            `${getErrorMessage(saveError, 'Não foi possível salvar o patrocinador.')} A imagem enviada não pôde ser removida: ${getErrorMessage(
              cleanupError,
              'erro desconhecido'
            )}`
          );
          return;
        }
      }
      setFormError(getErrorMessage(saveError, 'Não foi possível salvar o patrocinador.'));
    } finally {
      setBusy(false);
    }
  }

  async function removeOne(sponsor: Sponsor) {
    setBusy(true);
    setFormError(null);
    try {
      await deleteSponsor(ownerId, sponsor);
      setConfirmDeleteId(null);
      if (editingSponsor?.id === sponsor.id) {
        resetForm();
      }
    } catch (deleteError) {
      setFormError(getErrorMessage(deleteError, 'Não foi possível excluir o patrocinador.'));
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  const previewUri = imageAsset?.uri ??
    (editingSponsor ? getSponsorImageUrl(editingSponsor.image_path) : null);

  return (
    <>
      <SectionCard
        title={editingSponsor ? 'Editar patrocinador' : 'Adicionar patrocinador'}
        subtitle="A imagem deve ser PNG, JPG ou WebP e ter no máximo 5 MB.">
        <TextInput
          accessibilityLabel="Nome do patrocinador"
          editable={!busy}
          onChangeText={setName}
          placeholder="Nome da marca"
          placeholderTextColor={theme.mutedText}
          style={formStyles.input}
          value={name}
        />
        <TextInput
          accessibilityLabel="Descrição do patrocinador"
          editable={!busy}
          onChangeText={setDescription}
          placeholder="Descrição ou mensagem curta (opcional)"
          placeholderTextColor={theme.mutedText}
          style={[formStyles.input, styles.multilineInput]}
          value={description}
          multiline
        />
        <TextInput
          accessibilityLabel="Site do patrocinador"
          autoCapitalize="none"
          editable={!busy}
          keyboardType="url"
          onChangeText={setWebsiteUrl}
          placeholder="https://site.com (opcional)"
          placeholderTextColor={theme.mutedText}
          style={formStyles.input}
          value={websiteUrl}
        />
        {previewUri ? (
          <Image
            accessibilityLabel={name ? `Imagem de ${name}` : 'Prévia do patrocinador'}
            source={{ uri: previewUri }}
            resizeMode="cover"
            style={[styles.preview, { borderColor: theme.border }]}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void chooseImage()}
          style={[formStyles.subtleButton, styles.imageButton]}>
          <Text style={formStyles.subtleText}>
            {imageAsset || editingSponsor ? 'Alterar imagem' : 'Escolher imagem'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: isActive }}
          disabled={busy}
          onPress={() => setIsActive((current) => !current)}
          style={[
            styles.statusToggle,
            {
              backgroundColor: isActive ? theme.accentSoft : theme.input,
              borderColor: theme.border,
            },
          ]}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isActive ? theme.accent : theme.mutedText },
            ]}
          />
          <Text style={[styles.statusText, { color: theme.text }]}>
            {isActive ? 'Visível na página inicial' : 'Oculto na página inicial'}
          </Text>
        </Pressable>
        {formError && <StatusMessage error>{formError}</StatusMessage>}
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void saveSponsor()}
          style={({ pressed }) => [
            formStyles.primaryButton,
            pressed && formStyles.pressed,
            busy && formStyles.disabled,
          ]}>
          {busy ? (
            <ActivityIndicator color={theme.accentText} />
          ) : (
            <Text style={formStyles.primaryButtonText}>
              {editingSponsor ? 'Salvar alterações' : 'Cadastrar patrocinador'}
            </Text>
          )}
        </Pressable>
        {editingSponsor && (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={resetForm}
            style={formStyles.subtleButton}>
            <Text style={formStyles.subtleText}>Cancelar edição</Text>
          </Pressable>
        )}
      </SectionCard>

      <SectionCard title={`Seus patrocinadores · ${sponsors.length}`}>
        {loading ? (
          <ActivityIndicator color={theme.accent} style={styles.loader} />
        ) : error ? (
          <StatusMessage error>{error}</StatusMessage>
        ) : sponsors.length === 0 ? (
          <View style={[styles.emptyState, { borderColor: theme.border }]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Sua primeira parceria começa aqui
            </Text>
            <Text style={[styles.emptyDescription, { color: theme.mutedText }]}>
              Cadastre uma marca para destacar seus apoiadores na página inicial.
            </Text>
          </View>
        ) : (
          sponsors.map((sponsor) => (
            <View
              key={sponsor.id}
              style={[styles.sponsorRow, { borderTopColor: theme.border }]}>
              <Image
                accessibilityLabel={`Imagem de ${sponsor.name}`}
                source={{ uri: getSponsorImageUrl(sponsor.image_path) }}
                resizeMode="cover"
                style={[styles.sponsorImage, { borderColor: theme.border }]}
              />
              <View style={styles.sponsorInfo}>
                <Text numberOfLines={1} style={[styles.sponsorName, { color: theme.text }]}>
                  {sponsor.name}
                </Text>
                <Text style={[styles.sponsorMeta, { color: theme.mutedText }]}>
                  {sponsor.is_active ? 'Visível na home' : 'Oculto na home'}
                </Text>
              </View>
              {confirmDeleteId === sponsor.id ? (
                <View style={styles.confirmActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => void removeOne(sponsor)}
                    style={formStyles.dangerButton}>
                    <Text style={formStyles.dangerText}>Confirmar</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => setConfirmDeleteId(null)}
                    style={formStyles.subtleButton}>
                    <Text style={formStyles.subtleText}>Cancelar</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.rowActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => startEdit(sponsor)}
                    style={formStyles.subtleButton}>
                    <Text style={formStyles.subtleText}>Editar</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => setConfirmDeleteId(sponsor.id)}
                    style={formStyles.dangerButton}>
                    <Text style={formStyles.dangerText}>Excluir</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
        )}
      </SectionCard>
    </>
  );
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

const styles = StyleSheet.create({
  multilineInput: {
    minHeight: 86,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  preview: {
    aspectRatio: 16 / 9,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 16,
    width: '100%',
  },
  imageButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  statusToggle: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    minHeight: 40,
    paddingHorizontal: 13,
  },
  statusDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
  },
  loader: {
    marginVertical: 24,
  },
  emptyState: {
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 16,
    padding: 18,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyDescription: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  sponsorRow: {
    alignItems: 'center',
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
    paddingTop: 14,
  },
  sponsorImage: {
    borderRadius: 10,
    borderWidth: 1,
    height: 62,
    width: 84,
  },
  sponsorInfo: {
    flex: 1,
    minWidth: 0,
  },
  sponsorName: {
    fontSize: 14,
    fontWeight: '700',
  },
  sponsorMeta: {
    fontSize: 11,
    marginTop: 4,
  },
  confirmActions: {
    alignItems: 'flex-end',
    gap: 4,
  },
  rowActions: {
    alignItems: 'flex-end',
    gap: 2,
  },
});
