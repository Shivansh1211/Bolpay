package com.bolpay.repository;

import com.bolpay.entity.OtpSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.stereotype.Repository;
import jakarta.persistence.LockModeType;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Repository for OTP session entity
 */
@Repository
public interface OtpSessionRepository extends JpaRepository<OtpSession, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select s from OtpSession s where s.challengeId = :challenge and s.phoneNumber = :phone")
    Optional<OtpSession> findChallengeForUpdate(
            @org.springframework.data.repository.query.Param("challenge") String challenge,
            @org.springframework.data.repository.query.Param("phone") String phone);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<OtpSession> findFirstByPhoneNumberAndUsedAtIsNullAndExpiresAtAfterOrderByCreatedAtDescIdDesc(
            String phoneNumber, LocalDateTime now);

    Optional<OtpSession> findFirstByPhoneNumberAndUsedAtIsNullOrderByCreatedAtDescIdDesc(String phoneNumber);

    List<OtpSession> findByPhoneNumberAndUsedAtIsNull(String phoneNumber);

    void deleteByExpiresAtBefore(LocalDateTime now);
}
