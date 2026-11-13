import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calculateStandings,
  generateGroupFixtures,
  generateKnockoutFixtures,
  generateRoundRobinFixtures,
} from './competition.ts';

const teams = [
  { id: 'a', tournament_id: 't', club_id: 'ca', club_name_snapshot: 'Alfa', crest_path_snapshot: null, group_name: null },
  { id: 'b', tournament_id: 't', club_id: 'cb', club_name_snapshot: 'Beta', crest_path_snapshot: null, group_name: null },
  { id: 'c', tournament_id: 't', club_id: 'cc', club_name_snapshot: 'Gama', crest_path_snapshot: null, group_name: null },
];

test('gera uma partida por par em turno único, com folga para quantidade ímpar', () => {
  const fixtures = generateRoundRobinFixtures(['a', 'b', 'c']);

  assert.equal(fixtures.length, 3);
  assert.equal(new Set(fixtures.map((item) => [item.home_team_id, item.away_team_id].sort().join(':'))).size, 3);
  assert.deepEqual([...new Set(fixtures.map((item) => item.round_number))], [1, 2, 3]);
});

test('returno duplica os confrontos invertendo mando e rodada', () => {
  const fixtures = generateRoundRobinFixtures(['a', 'b', 'c', 'd'], true);
  const firstLeg = fixtures.filter((item) => item.round_number <= 3);
  const secondLeg = fixtures.filter((item) => item.round_number > 3);

  assert.equal(fixtures.length, 12);
  for (const fixture of firstLeg) {
    assert.ok(
      secondLeg.some(
        (returnFixture) =>
          returnFixture.home_team_id === fixture.away_team_id &&
          returnFixture.away_team_id === fixture.home_team_id &&
          returnFixture.round_number === fixture.round_number + 3
      )
    );
  }
});

test('rejeita participantes inválidos', () => {
  assert.throws(() => generateRoundRobinFixtures(['a']), /pelo menos dois/);
  assert.throws(() => generateRoundRobinFixtures(['a', 'a']), /únicos e válidos/);
});

test('gera confrontos independentes por grupo e ida e volta opcional', () => {
  const fixtures = generateGroupFixtures(
    [
      { name: 'Chave A', teamIds: ['a', 'b', 'c'] },
      { name: 'Chave B', teamIds: ['d', 'e'] },
    ],
    true
  );

  assert.equal(fixtures.length, 8);
  assert.equal(fixtures.filter((fixture) => fixture.group_name === 'Chave A').length, 6);
  assert.equal(fixtures.filter((fixture) => fixture.group_name === 'Chave B').length, 2);
});

test('rejeita grupos duplicados, repetição de clubes e grupos com um time', () => {
  assert.throws(
    () => generateGroupFixtures([{ name: 'A', teamIds: ['a', 'b'] }]),
    /pelo menos dois grupos/
  );
  assert.throws(
    () =>
      generateGroupFixtures([
        { name: 'A', teamIds: ['a', 'b'] },
        { name: 'a', teamIds: ['c', 'd'] },
      ]),
    /nomes dos grupos/
  );
  assert.throws(
    () =>
      generateGroupFixtures([
        { name: 'A', teamIds: ['a', 'b'] },
        { name: 'B', teamIds: ['a', 'c'] },
      ]),
    /apenas um grupo/
  );
  assert.throws(
    () =>
      generateGroupFixtures([
        { name: 'A', teamIds: ['a'] },
        { name: 'B', teamIds: ['b', 'c'] },
      ]),
    /pelo menos dois clubes/
  );
});

test('gera mata-mata com cruzamento de cabeças de chave e rejeita tamanhos inválidos', () => {
  assert.deepEqual(generateKnockoutFixtures(['1', '2', '3', '4']), [
    { round_number: 1, home_team_id: '1', away_team_id: '4' },
    { round_number: 1, home_team_id: '2', away_team_id: '3' },
  ]);
  assert.throws(() => generateKnockoutFixtures(['a', 'b', 'c']), /potência de 2/);
});

test('calcula classificação apenas com partidas finalizadas e aplica desempates', () => {
  const matches = [
    {
      id: 'm1',
      tournament_id: 't',
      round_number: 1,
      home_team_id: 'a',
      away_team_id: 'b',
      home_score: 2,
      away_score: 0,
      status: 'finished',
      starts_at: null,
    },
    {
      id: 'm2',
      tournament_id: 't',
      round_number: 1,
      home_team_id: 'b',
      away_team_id: 'c',
      home_score: 3,
      away_score: 3,
      status: 'finished',
      starts_at: null,
    },
    {
      id: 'm3',
      tournament_id: 't',
      round_number: 2,
      home_team_id: 'a',
      away_team_id: 'c',
      home_score: null,
      away_score: null,
      status: 'scheduled',
      starts_at: null,
    },
  ];

  const standings = calculateStandings(teams, matches, {
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
  });

  assert.deepEqual(standings.map((row) => row.team_id), ['a', 'c', 'b']);
  assert.equal(standings[0].points, 3);
  assert.equal(standings[1].played, 1);
  assert.equal(standings[2].played, 2);
});

test('vitórias desempata antes do saldo de gols', () => {
  const teamsWithTie = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
    id,
    tournament_id: 't',
    club_id: `club-${id}`,
    club_name_snapshot: id,
    crest_path_snapshot: null,
    group_name: null,
  }));
  const matches = [
    { id: 'm1', tournament_id: 't', round_number: 1, home_team_id: 'a', away_team_id: 'c', home_score: 1, away_score: 0, status: 'finished', starts_at: null },
    { id: 'm2', tournament_id: 't', round_number: 1, home_team_id: 'd', away_team_id: 'a', home_score: 5, away_score: 0, status: 'finished', starts_at: null },
    { id: 'm3', tournament_id: 't', round_number: 1, home_team_id: 'b', away_team_id: 'c', home_score: 0, away_score: 0, status: 'finished', starts_at: null },
    { id: 'm4', tournament_id: 't', round_number: 2, home_team_id: 'b', away_team_id: 'd', home_score: 0, away_score: 0, status: 'finished', starts_at: null },
    { id: 'm5', tournament_id: 't', round_number: 3, home_team_id: 'b', away_team_id: 'e', home_score: 0, away_score: 0, status: 'finished', starts_at: null },
  ];

  const standings = calculateStandings(teamsWithTie, matches, {
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
  });

  assert.equal(standings.findIndex((row) => row.team_id === 'a'), 1);
  assert.equal(standings.findIndex((row) => row.team_id === 'b'), 2);
});
